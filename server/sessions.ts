import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';

const SESSION_MS = 8 * 60 * 60 * 1000;
const accountId = z.string().regex(/^[a-z0-9_]{3,32}$/);
const loginInput = z.object({ username:z.union([accountId,z.email().max(120)]), password:z.string().min(1).max(72), remember:z.boolean().optional() }).strict();
const registrationInput = z.object({username:accountId,password:z.string().min(12).max(72),role:z.enum(['patient','donor'])}).strict();
const recoveryInput = z.object({ username: accountId, recoveryKey: z.string().uuid(), password: z.string().min(12).max(72) }).strict();

export function cookieValue(header: string | undefined, name: string): string | undefined {
  return header?.split(';').map(part => part.trim()).find(part => part.startsWith(name + '='))?.slice(name.length + 1);
}

export function sameOrigin(origin: string | undefined, expected: string, fetchSite?: string): boolean {
  if (fetchSite === 'cross-site') return false;
  return !origin || origin === expected;
}

export function installSessions(app, { mongoose, User, Audit, secret, disconnect }) {
  const production = process.env.NODE_ENV === 'production';
  const name = production ? '__Host-liferoute_session' : 'liferoute_session';
  const options = { httpOnly: true, secure: production, sameSite: 'strict', path: '/' } as const;
  const sessionSchema = new mongoose.Schema({ _id:String, userId:{type:String,index:true}, expiresAt:Date }, { versionKey:false });
  sessionSchema.index({ expiresAt:1 }, { expireAfterSeconds:0 });
  const Session = mongoose.model('AuthSession', sessionSchema);
  const dummyHash = bcrypt.hashSync(randomUUID(), 10);
  const wrap = handler => (req,res,next) => Promise.resolve().then(() => handler(req,res,next)).catch(next);
  const limiter = limit => rateLimit({ windowMs:60000, limit, standardHeaders:true, legacyHeaders:false, message:{error:'Too many requests. Try again shortly.'} });
  const parse = (schema, body) => {
    const value = schema.safeParse(body);
    if (!value.success) throw Object.assign(Error('Invalid account information.'), { status:400 });
    if (value.data.password && Buffer.byteLength(value.data.password) > 72) throw Object.assign(Error('Password exceeds 72 bytes.'), { status:400 });
    return value.data;
  };

  async function identity(header?: string) {
    try {
      const token = cookieValue(header, name);
      const payload = jwt.verify(token ?? '', secret, { algorithms:['HS256'], audience:'liferoute-app' });
      if (typeof payload === 'string' || typeof payload.sub !== 'string' || typeof payload.jti !== 'string' || typeof payload.exp !== 'number') return null;
      const record = await Session.exists({ _id:payload.jti, userId:payload.sub, expiresAt:{ $gt:new Date() } });
      if (!record) return null;
      const user = await User.findById(payload.sub).select('_id role hospital disabled').lean();
      return user && !user.disabled ? { user, expiresAt:payload.exp * 1000, sessionId:payload.jti } : null;
    } catch { return null; }
  }

  const project = user => ({ id:user._id, role:user.role, hospital:user.hospital });
  const fail = (res,status,error) => res.status(status).json({error});

  app.use('/api', (req,res,next) => {
    const expected = process.env.APP_ORIGIN || req.protocol + '://' + req.get('host');
    if (!['GET','HEAD','OPTIONS'].includes(req.method) && !sameOrigin(req.get('origin'), expected, req.get('sec-fetch-site'))) return fail(res,403,'Cross-origin request rejected.');
    next();
  });

  app.post('/api/auth/login', limiter(20), wrap(async (req,res) => {
    const { username, password, remember } = parse(loginInput, req.body);
    const user = username.includes('@') ? await User.findOne({email:username.toLowerCase()}) : await User.findById(username);
    const valid = await bcrypt.compare(password, user?.password ?? dummyHash);
    if (!user || user.disabled || !valid) return fail(res,401,'Invalid credentials');
    const old = await identity(req.headers.cookie);
    if (old) {
      await Session.deleteOne({ _id:old.sessionId });
      disconnect(old.sessionId);
    }
    const sessionId = randomUUID();
    const ttl = remember ? 24*60*60*1000 : SESSION_MS;
    await Session.create({ _id:sessionId, userId:user._id, expiresAt:new Date(Date.now() + ttl) });
    const token = jwt.sign({}, secret, { subject:user._id, jwtid:sessionId, audience:'liferoute-app', expiresIn:ttl/1000 });
    res.cookie(name, token, { ...options, ...(remember?{maxAge:ttl}:{}) });
    res.json({ user:project(user) });
  }));

  app.post('/api/auth/register', limiter(6), wrap(async (req,res) => {
    const { username, password, role } = parse(registrationInput, req.body);
    const recoveryKey = randomUUID();
    try {
      await User.create({ _id:username, role, password:await bcrypt.hash(password, 12), recoveryHash:await bcrypt.hash(recoveryKey, 12), recoveryExpiresAt:new Date(Date.now()+30*86400000) });
    } catch (error) {
      if (error.code === 11000) return fail(res,409,'Choose a different username.');
      throw error;
    }
    await Audit.create({ actor:username, action:'public account registered', entity:username, at:new Date() });
    res.status(201).json({user:{id:username,role},recoveryKey});
  }));

  app.post('/api/auth/reset', limiter(6), wrap(async (req,res) => {
    const { username, password, recoveryKey } = parse(recoveryInput, req.body);
    const user=await User.findById(username);
    if (!await bcrypt.compare(recoveryKey,user?.recoveryHash ?? dummyHash) || !user?.recoveryHash || user.disabled || (user.recoveryExpiresAt && user.recoveryExpiresAt <= new Date())) return fail(res,401,'Invalid recovery information');
    const nextKey=randomUUID();
    const result=await User.updateOne({_id:username,recoveryHash:user.recoveryHash},{$set:{password:await bcrypt.hash(password,12),recoveryHash:await bcrypt.hash(nextKey,12),recoveryExpiresAt:new Date(Date.now()+30*86400000)}});
    if (!result.modifiedCount) return fail(res,409,'Recovery information has already been used');
    await revoke(username);
    await Audit.create({actor:username,action:'password recovered',entity:username,at:new Date()});
    res.json({recoveryKey:nextKey});
  }));

  async function revoke(userId){
    const sessions=await Session.find({userId}).select('_id').lean();
    await Session.deleteMany({userId});
    for(const row of sessions)disconnect(row._id);
  }

  app.patch('/api/auth/password', limiter(6), wrap(async(req,res)=>{
    const identityRecord=await identity(req.headers.cookie);
    if(!identityRecord)return fail(res,401,'Unauthorized');
    const {password,current}=parse(z.object({password:z.string().min(12).max(72),current:z.string().min(1).max(72)}).strict(),req.body);
    const account=await User.findById(identityRecord.user._id);
    if(Buffer.byteLength(current)>72||!account||account.disabled||!await bcrypt.compare(current,account.password))return fail(res,401,'Current password is incorrect');
    const changed=await User.updateOne({_id:account._id,password:account.password},{$set:{password:await bcrypt.hash(password,12)},$unset:{recoveryHash:1,recoveryExpiresAt:1}});
    if(!changed.modifiedCount)return fail(res,409,'Password was already changed');
    await revoke(account._id);
    await Audit.create({actor:account._id,action:'account password changed',entity:account._id,at:new Date()});
    res.clearCookie(name,options).json({signedOut:true});
  }));

  app.get('/api/auth/session', wrap(async (req,res) => {
    const current = await identity(req.headers.cookie);
    return current ? res.json({ user:project(current.user) }) : fail(res,401,'Unauthorized');
  }));

  app.post('/api/auth/logout', wrap(async (req,res) => {
    const current = await identity(req.headers.cookie);
    if (current) {
      await Session.deleteOne({ _id:current.sessionId });
      disconnect(current.sessionId);
    }
    res.clearCookie(name,options).json({signedOut:true});
  }));

  app.use('/api',wrap(async(req,res,next)=>{
    const current = await identity(req.headers.cookie);
    if(!current)return fail(res,401,'Unauthorized');
    req.user=current.user;
    next();
  }));

  return { identity, revoke, ready:Session.init() };
}
