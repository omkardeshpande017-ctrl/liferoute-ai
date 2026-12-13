import { randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import { capabilities } from './engine.js';

const accountInput = z.object({
  username:z.string().regex(/^[a-z0-9_]{3,32}$/),
  email:z.email().max(120).optional(),
  role:z.enum(['dispatcher','paramedic','hospital','doctor']),
  hospital:z.string().regex(/^[a-z0-9_]{2,40}$/).optional(),
}).strict();

const hospitalInput = z.object({
  id:z.string().regex(/^[a-z0-9_]{2,40}$/),
  name:z.string().trim().min(2).max(90),
  contact:z.string().trim().max(100),
  capabilities:z.array(z.enum(capabilities as [string,...string[]])).min(1).max(10),
  active:z.boolean(),
  eta:z.number().int().min(1).max(120),
  x:z.number().int().min(1).max(99),
  y:z.number().int().min(1).max(99),
}).strict();

export function installAdmin(app,{User,Hospital,Case,audit,fail,roles,wrap,tx,revoke}){
  const parse=(contract,input)=>{
    const result=contract.safeParse(input);
    if(!result.success)fail('Check the administrative form values');
    return result.data;
  };

  app.get('/api/admin/accounts',wrap(async(req,res)=>{
    roles(req,'admin');
    const users=await User.find().select('_id role hospital disabled email').sort({_id:1}).limit(200).lean();
    res.json(users);
  }));

  app.post('/api/admin/accounts',wrap(async(req,res)=>{
    roles(req,'admin');
    const {username,email,role,hospital}=parse(accountInput,req.body);
    const needsHospital=['hospital','doctor'].includes(role);
    if(needsHospital!==Boolean(hospital)||hospital&&!await Hospital.exists({_id:hospital}))fail('Choose an existing hospital for a hospital staff account');
    const password='Demo-'+randomUUID();
    const hash=await bcrypt.hash(password,12);
    try{
      await tx(async session=>{
        await User.create([{_id:username,email:email?.toLowerCase(),role,hospital,password:hash,disabled:true}],{session});
        await audit(session,req.user,'demo account provisioned disabled',username);
      });
    }catch(error){
      if(error.code===11000)fail('Username or email already exists',409);
      throw error;
    }
    res.status(201).json({username,temporaryPassword:password});
  }));

  app.patch('/api/admin/accounts/:id/activation',wrap(async(req,res)=>{
    roles(req,'admin');
    const {active}=parse(z.object({active:z.boolean()}).strict(),req.body);
    if(req.params.id===req.user._id)fail('Your administering account cannot be deactivated',409);
    await tx(async session=>{
      const user=await User.findOneAndUpdate({_id:req.params.id,role:{$ne:'admin'}},{$set:{disabled:!active}},{session});
      if(!user)fail('Manageable account not found',404);
      await audit(session,req.user,active?'account activated':'account disabled',req.params.id);
    });
    if(!active)await revoke(req.params.id);
    res.json({active});
  }));

  app.post('/api/admin/accounts/:id/recovery',wrap(async(req,res)=>{
    roles(req,'admin');
    const recoveryKey=randomUUID();
    const expiresAt=new Date(Date.now()+30*60000);
    const hash=await bcrypt.hash(recoveryKey,12);
    await tx(async session=>{
      const result=await User.updateOne({_id:req.params.id,role:{$ne:'admin'}},{$set:{recoveryHash:hash,recoveryExpiresAt:expiresAt}},{session});
      if(!result.matchedCount)fail('Manageable account not found',404);
      await audit(session,req.user,'short-lived recovery key issued',req.params.id);
    });
    res.json({recoveryKey,expiresAt});
  }));

  app.put('/api/admin/hospitals/:id',wrap(async(req,res)=>{
    roles(req,'admin');
    const {id,...fields}=parse(hospitalInput,{...req.body,id:req.params.id});
    const result=await tx(async session=>{
      const hospital=await Hospital.findOneAndUpdate({_id:id},{$set:fields,$setOnInsert:{available:{},reserved:{},occupied:{},source:'unverified',readiness:80},$inc:{revision:1}},{upsert:true,returnDocument:'after',setDefaultsOnInsert:false,session});
      await audit(session,req.user,'fictional hospital metadata updated',id);
      return hospital;
    });
    res.json(result);
  }));

  app.get('/api/admin/overview',wrap(async(req,res)=>{
    roles(req,'admin');
    const [hospitals,dispatchers,states]=await Promise.all([
      Hospital.find().select('name active available reserved occupied updatedAt').lean(),
      User.countDocuments({role:'dispatcher',disabled:{$ne:true}}),
      Case.aggregate([{ $group:{_id:'$status',count:{$sum:1}} }]),
    ]);
    const totals=Object.fromEntries(states.map(state=>[state._id,state.count]));
    res.json({hospitals,dispatchers,totals});
  }));
}
