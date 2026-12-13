import { installAdmin } from './operations-admin.ts';
import { classifyIntake, recommendHospitals } from './intelligence-bridge.js';
import { parseCaseIntake, rejectionReasons } from './case-intake.ts';
import { mountApiDocs } from './api-docs.js';
import { forecastForHospital } from './ml-bridge.js';
import { installDispatch } from './dispatch.ts';
import { installSessions, sameOrigin } from './sessions.ts';
import { HOLD_MS, newAppointment, sosAudience, sosProjection } from './pulseforge.js';
import { capacityIntelligence } from './capacity-ml.js';
import { runPublicSimulation } from './public-simulation.js';
import { isHospitalStaff, caseScope, patientView, destinationReady, nextEligibleHospital, tripScope } from './roles.js';
import { createServer } from 'node:http';
import { attachRealtime, audienceFor, donorZones, matchDonors } from './realtime.js';
import { intake, demandOutlook, disasterCases, compareRouting } from './roadmap.js';
import express from 'express';import mongoose from 'mongoose';import bcrypt from 'bcryptjs';import helmet from 'helmet';import rateLimit from 'express-rate-limit';import {randomUUID} from 'node:crypto';import {resolve} from 'node:path';import {rank,matchPolicy,types,capabilities,classify,extract,forecast} from './engine.js';
const {MONGO_URI,JWT_SECRET,DEMO_PASSWORD}=process.env;if(!MONGO_URI||!JWT_SECRET||JWT_SECRET.length<32||JWT_SECRET.startsWith('replace-')||(process.env.SEED_DEMO==='true'&&(!DEMO_PASSWORD||DEMO_PASSWORD.length<12)))throw Error('Configure .env');await mongoose.connect(MONGO_URI);const schema=(fields)=>new mongoose.Schema(fields,{versionKey:false});const H=mongoose.model('Hospital',schema({_id:String,name:String,contact:String,edStatus:String,capabilities:[String],active:Boolean,eta:Number,readiness:Number,available:Object,reserved:Object,occupied:Object,updatedAt:Date,source:String,actor:String,revision:{type:Number,default:0},x:Number,y:Number}));const C=mongoose.model('Case',schema({_id:String,owner:String,patient:String,family:String,assignedDriver:String,vehicle:String,holdUntil:Date,coordinationV2:Boolean,destinationConfirmedAt:Date,handoverAt:Date,intakeDetails:Object,autoFallback:Boolean,capability:String,severity:String,pickup:String,requirements:Object,status:String,offers:[Object],destination:String,timeline:[Object],createdAt:Date}));const userSchema=schema({_id:String,role:String,hospital:String,password:String,email:String,recoveryHash:String,recoveryExpiresAt:Date,disabled:Boolean});
userSchema.index({email:1},{unique:true,partialFilterExpression:{email:{$type:'string'}}});
const U=mongoose.model('User',userSchema);const A=mongoose.model('Audit',schema({actor:String,action:String,entity:String,at:Date}));await Promise.all([H.init(),C.init(),U.init(),A.init()]);
if(process.env.SEED_DEMO==='true') {
for(const [id,name,eta,icu,vent,caps,x,y] of [['citycare','CityCare',12,4,3,['cardiac','general'],75,25],['lifeline','Lifeline',17,2,1,['cardiac','trauma','general'],85,75],['general','General Hospital',9,5,0,['general'],45,20],['riverside','Riverside Medical',21,3,2,['general','trauma'],21,50],['hillview','Hillview Hospital',25,2,2,['general','cardiac'],65,87],['lakeside','Lakeside Medical',19,3,2,['general','cardiac'],31,76],['orchard','Orchard Trauma Centre',24,4,2,['general','trauma'],12,38],['harbor','Harbor Hospital',22,2,1,['general','cardiac'],50,91],['summit','Summit Medical',28,5,3,['general','trauma','cardiac'],89,22],['cedar','Cedar Community Hospital',15,2,0,['general'],40,48]])await H.updateOne({_id:id},{$setOnInsert:{name,eta,capabilities:caps,active:true,readiness:100,available:{icu_bed:icu,general_bed:8,oxygen_unit:6,specialist_slot:1,ventilator:vent,blood_unit:4},reserved:{icu_bed:0,general_bed:0,oxygen_unit:0,specialist_slot:0,ventilator:0,blood_unit:0},updatedAt:new Date(),source:'seed',x,y}},{upsert:true});
for(const [id,tags] of Object.entries({
  citycare:['stroke','respiratory'],lifeline:['stroke','road_accident','respiratory'],general:['other'],
  riverside:['road_accident','burn'],hillview:['pediatric','obstetric'],lakeside:['respiratory','pediatric'],
  orchard:['road_accident','burn'],harbor:['obstetric','respiratory'],summit:['stroke','road_accident','burn'],cedar:['other'],
}))await H.updateOne({_id:id},{$addToSet:{capabilities:{$each:tags}}});
for (const key of ['general_bed','oxygen_unit','specialist_slot']) {
  await H.updateMany({['available.'+key]:{$exists:false}},{$set:{['available.'+key]:{general_bed:8,oxygen_unit:6,specialist_slot:1}[key],['reserved.'+key]:0},$inc:{revision:1}});
}
for(const [id,role,hospital] of [['dispatcher','dispatcher'],['paramedic','paramedic'],['admin','admin'],['citycare','hospital','citycare'],['lifeline','hospital','lifeline'],['general','hospital','general'],['riverside','hospital','riverside'],['hillview','hospital','hillview'],['lakeside','hospital','lakeside'],['orchard','hospital','orchard'],['harbor','hospital','harbor'],['summit','hospital','summit'],['cedar','hospital','cedar'],['doctor_citycare','doctor','citycare'],['doctor_lifeline','doctor','lifeline'],['doctor_general','doctor','general'],['doctor_riverside','doctor','riverside'],['doctor_hillview','doctor','hillview'],['patient01','patient'],['patient02','patient'],['family01','family'],['donor01','donor'],['bank_north','bank','north'],['bank_central','bank','central'],['ambulance07','paramedic']])await U.updateOne({_id:id},{$setOnInsert:{role,hospital,password:await bcrypt.hash(DEMO_PASSWORD,10)}},{upsert:true});
}
const policy=matchPolicy();
const app=express();app.disable('x-powered-by');if(process.env.TRUST_PROXY==='1')app.set('trust proxy',1);app.use(helmet({contentSecurityPolicy:{directives:{'style-src':["'self'","'unsafe-inline'"], 'upgrade-insecure-requests':null}}}));app.use('/api',(q,r,n)=>{r.set('Cache-Control','no-store');n();});app.use(express.json({limit:'32kb'}));const fail=(message,status=400)=>{throw Object.assign(Error(message),{status});};const wrap=f=>(q,r,n)=>Promise.resolve().then(()=>f(q,r,n)).catch(n);const audit=(s,u,action,entity)=>A.create([{actor:u._id,action,entity,at:new Date()}],{session:s});const event=(c,status,actor)=>{c.status=status;c.timeline.push({status,actor,at:new Date()});};const queuedNotices = new WeakMap();
const tx=async f=>{
  const session=await mongoose.startSession();
  try {
    const result=await session.withTransaction(()=>{
      queuedNotices.set(session,[]);
      return f(session);
    });
    for(const notice of queuedNotices.get(session)??[])io.to(notice.audiences).emit('notice:new',{_id:notice._id,title:notice.title,entity:notice.entity,createdAt:notice.createdAt,read:false});
    return result;
  } finally {
    queuedNotices.delete(session);
    await session.endSession();
  }
};const roles=(q,...r)=>{if(!r.includes(q.user.role))fail('Forbidden',403);};const view=(c,u)=>{const v=c.toObject?c.toObject():{...c};if(isHospitalStaff(u)){v.offers=v.offers.filter(o=>o.hospital===u.hospital);v.timeline=v.timeline.map(({status,at})=>({status,at}));
delete v.owner;delete v.patient;delete v.family;
if(v.destination!==u.hospital){
  delete v.destination;delete v.destinationConfirmedAt;delete v.handoverAt;
  if(!v.offers.some(o=>o.status==='PENDING'&&new Date(o.expiresAt).getTime()>Date.now()))delete v.intakeDetails;
}}return v;};const scope=caseScope;const getCase=async(q,s)=>{const c=await C.findOne({_id:q.params.id,...scope(q.user)}).session(s||null);if(!c)fail('Case not found',404);return c;};const expire=async(c,s)=>{const o=c.offers.find(o=>o.status==='PENDING');if(o&&new Date(o.expiresAt)<=new Date()){o.status='EXPIRED';c.markModified('offers');event(c,'MATCHING','system');await c.save({session:s});await audit(s,{_id:'system'},'offer expired',c._id);await notify(s,['user:'+c.owner,'role:dispatcher'],'Hospital confirmation timed out',c._id);await fallback(c,s);}};
async function fallback(item,session){
  if(!item.autoFallback)return;
  const rows=rank(await H.find().session(session).lean(),item.toObject());
  const next=nextEligibleHospital(rows,item.offers);
  if(!next){
    await notify(session,['user:'+item.owner,'role:dispatcher'],'No eligible fallback hospital',item._id);
    return;
  }
  item.offers.push({id:randomUUID(),hospital:next.hospital,status:'PENDING',requestedAt:new Date(),expiresAt:new Date(Date.now()+policy.timeoutMs)});
  event(item,'PENDING_CONFIRMATION','system');
  item.markModified('offers');
  await item.save({session});
  await audit(session,{_id:'system'},'fallback offer',item._id);
  await notify(session,['hospital:'+next.hospital],'Fallback hospital offer',item._id);
  await notify(session,['user:'+item.owner,'role:dispatcher'],'Offer sent to the next eligible hospital',item._id);
}
async function expireHold(item,session){
  if(item?.status!=='CONFIRMED'||!item.holdUntil||item.holdUntil>Date.now())return;
  const hospital=await H.findById(item.destination).session(session);
  if(!hospital)fail('Reservation hospital unavailable',409);
  for(const key of types){
    const quantity=item.requirements[key]??0;
    hospital.available[key]=(hospital.available[key]??0)+quantity;
    hospital.reserved[key]=(hospital.reserved[key]??0)-quantity;
  }
  hospital.markModified('available');hospital.markModified('reserved');
  hospital.revision=(hospital.revision??0)+1;
  await hospital.save({session});
  const previous=item.destination;
  const offer=item.offers.find(candidate=>candidate.hospital===previous&&candidate.status==='ACCEPTED');
  if(offer){offer.status='HOLD_EXPIRED';item.markModified('offers');}
  item.destination=undefined;item.holdUntil=undefined;item.destinationConfirmedAt=undefined;
  event(item,'MATCHING','system');
  await item.save({session});
  await audit(session,{_id:'system'},'resource hold expired',item._id);
  await notify(session,['user:'+item.owner,'role:dispatcher','hospital:'+previous],'Pre-departure resource hold expired',item._id);
  await fallback(item,session);
}
app.get('/healthz',(q,r)=>r.status(mongoose.connection.readyState===1?200:503).json({ready:mongoose.connection.readyState===1}));app.get('/api/public/simulation',rateLimit({windowMs:60000,limit:60}),wrap(async(q,r)=>{
  const {scenario='cardiac',condition='normal'}=q.query;
  const result=typeof scenario==='string'&&typeof condition==='string'&&runPublicSimulation(scenario,condition);
  if(!result)fail('Unknown public simulation option');
  r.json(result);
}));mountApiDocs(app);
const sessions=installSessions(app,{mongoose,User:U,Audit:A,secret:JWT_SECRET,disconnect:id=>io.in('session:'+id).disconnectSockets(true)});
await sessions.ready;
app.use('/api',(q,r,n)=>{
  if(['patient','family'].includes(q.user.role)&&!(q.method==='GET'&&q.path==='/patient/cases')&&!(q.user.role==='patient'&&q.path==='/incidents'&&['GET','POST'].includes(q.method)))return r.status(403).json({error:'Forbidden'});
  if(['bank','donor'].includes(q.user.role)&&!['/blood-sos','/donors/profile','/notices'].some(path=>q.path===path||q.path.startsWith(path+'/')))return r.status(403).json({error:'Forbidden'});
  n();
});
installAdmin(app,{User:U,Hospital:H,Case:C,audit,fail,roles,wrap,tx,revoke:sessions.revoke});
app.get('/api/patient/cases',wrap(async(q,r)=>{
  roles(q,'patient','family');
  const cases=await C.find(scope(q.user)).sort({createdAt:-1}).limit(50).lean();
  const hospitals=await H.find({_id:{$in:cases.map(item=>item.destination).filter(Boolean)}}).select('name').lean();
  const names=new Map(hospitals.map(hospital=>[hospital._id,hospital]));
  r.json(cases.map(item=>patientView(item,names.get(item.destination))));
}));
app.get('/api/dispatch/patients',wrap(async(q,r)=>{
  roles(q,'dispatcher','paramedic');
  r.json(await U.find({role:'patient',_id:{$in:['patient01','patient02']}}).distinct('_id'));
}));
app.get('/api/dispatch/families',wrap(async(q,r)=>{roles(q,'dispatcher','paramedic');r.json(await U.find({role:'family'}).distinct('_id'));}));
app.get('/api/hospitals',wrap(async(q,r)=>r.json((await H.find(isHospitalStaff(q.user)?{_id:q.user.hospital}:{}).lean()).map(hospital=>({...hospital,freshnessMs:policy.freshnessMs})))));app.get('/api/emergencies',wrap(async(q,r)=>{const list=await C.find(scope(q.user)).sort({createdAt:-1});for(const c of list)if(c.status==='PENDING_CONFIRMATION')await tx(async s=>{const current=await C.findById(c._id).session(s);if(current)await expire(current,s);});r.json((await C.find(scope(q.user)).sort({createdAt:-1}).lean()).map(c=>view(c,q.user)));}));app.get('/api/emergencies/:id',wrap(async(q,r)=>r.json(view(await getCase(q),q.user))));
app.post('/api/emergencies',wrap(async(q,r)=>{roles(q,'dispatcher','paramedic');const {capability,severity,pickup,requirements,patient,family,autoFallback,details}=q.body??{};const intakeDetails=parseCaseIntake(details);if(!capabilities.includes(capability)||!['low','medium','high'].includes(severity)||typeof pickup!=='string'||!pickup.trim()||pickup.length>100||!types.every(k=>requirements?.[k]===undefined?['general_bed','oxygen_unit','specialist_slot'].includes(k):Number.isInteger(requirements[k])&&requirements[k]>=0&&requirements[k]<=20)||!requirements||typeof requirements!=='object'||Array.isArray(requirements))fail('Invalid synthetic case');if(patient!=null&&(typeof patient!=='string'||!await U.exists({_id:patient,role:'patient'})))fail('Invalid fictional patient account');if(family!=null&&(!patient||typeof family!=='string'||!await U.exists({_id:family,role:'family'})))fail('Select a linked patient and valid fictional family account');r.json(await tx(async s=>{const [c]=await C.create([{_id:randomUUID(),owner:q.user._id,patient,family,intakeDetails,coordinationV2:true,autoFallback:autoFallback===true,capability,severity,pickup,requirements:Object.fromEntries(types.map(k=>[k,requirements[k]??0])),status:'CREATED',offers:[],timeline:[{status:'CREATED',at:new Date(),actor:q.user._id}],createdAt:new Date()}],{session:s});await audit(s,q.user,'create',c._id);await notify(s,['role:dispatcher','role:admin'],'Fictional emergency created',c._id);return c;}));}));
app.post('/api/matching/:id',wrap(async(q,r)=>{roles(q,'dispatcher','paramedic');const c=await getCase(q);r.json(await recommendHospitals(await H.find().lean(),c.toObject()));}));
app.patch('/api/hospitals/:id/resources',wrap(async(q,r)=>{roles(q,'hospital','doctor','admin');if(isHospitalStaff(q.user)&&q.user.hospital!==q.params.id)fail('Forbidden',403);const {available,expectedRevision,edStatus}=q.body??{};if(edStatus!==undefined&&!['available','busy','critical','unavailable'].includes(edStatus))fail('Invalid emergency department status');if(!available||typeof available!=='object'||Array.isArray(available)||!types.every(k=>available[k]===undefined?['general_bed','oxygen_unit','specialist_slot'].includes(k):Number.isInteger(available[k])&&available[k]>=0&&available[k]<=100))fail('Invalid counts');r.json(await tx(async s=>{const h=await H.findById(q.params.id).session(s);if(!h)fail('Not found',404);if(!Number.isInteger(expectedRevision)||expectedRevision!==(h.revision??0))fail('Capacity changed; reload current counts',409);h.available=Object.fromEntries(types.map(k=>[k,available[k]??h.available?.[k]??0]));h.updatedAt=new Date();h.revision=(h.revision??0)+1;h.source='manual';h.actor=q.user._id;if(edStatus!==undefined)h.edStatus=edStatus;await h.save({session:s});await audit(s,q.user,'capacity update',h._id);await notify(s,['role:dispatcher','role:paramedic','role:admin','hospital:'+h._id],'Fictional hospital capacity verified',h._id);return h;}));}));
app.post('/api/cases/:id/offers',wrap(async(q,r)=>{roles(q,'dispatcher','paramedic');r.json(await tx(async s=>{const c=await getCase(q,s);await expire(c,s);if(!['CREATED','MATCHING'].includes(c.status))fail('Case cannot receive offer',409);const rows=rank(await H.find().session(s).lean(),c.toObject());if(!rows.some(h=>h.eligible&&h.hospital===q.body.hospital))fail('Hospital not eligible',409);c.offers.push({id:randomUUID(),hospital:q.body.hospital,status:'PENDING',requestedAt:new Date(),expiresAt:new Date(Date.now()+policy.timeoutMs)});event(c,'PENDING_CONFIRMATION',q.user._id);await c.save({session:s});await audit(s,q.user,'offer',c._id);await notify(s,['hospital:'+q.body.hospital],'New hospital offer',c._id);return c;}));}));
app.post('/api/offers/:id/response',wrap(async(q,r)=>{roles(q,'hospital','doctor');if(!['accept','reject'].includes(q.body.response))fail('Invalid response');r.json(await tx(async s=>{const c=await C.findOne({'offers.id':q.params.id,'offers.hospital':q.user.hospital}).session(s);const o=c?.offers.find(o=>o.id===q.params.id&&o.hospital===q.user.hospital);if(!o)fail('Not found',404);if(o.status==='ACCEPTED'&&q.body.response==='accept')return view(c,q.user);if(o.status!=='PENDING'||new Date(o.expiresAt)<=new Date()||c.status!=='PENDING_CONFIRMATION')fail('Offer inactive',409);if(q.body.response==='accept'){const h=await H.findById(o.hospital).session(s);if(!h||!rank([h.toObject()],c.toObject())[0].eligible)fail('Capacity changed; reject and rerank',409);for(const k of types){const count=c.requirements[k]??0;h.available[k]=(h.available[k]??0)-count;h.reserved[k]=(h.reserved[k]??0)+count;}h.markModified('available');h.markModified('reserved');h.revision=(h.revision??0)+1;await h.save({session:s});o.status='ACCEPTED';c.destination=h._id;c.holdUntil=new Date(Date.now()+HOLD_MS);event(c,'CONFIRMED',q.user._id);}else{if(c.coordinationV2&&!rejectionReasons.includes(q.body.reason))fail('Choose a rejection reason');o.status='REJECTED';o.reason=rejectionReasons.includes(q.body.reason)?q.body.reason:undefined;event(c,'MATCHING',q.user._id);}o.respondedAt=new Date();c.markModified('offers');await c.save({session:s});await audit(s,q.user,o.status,c._id);await notify(s,['user:'+c.owner,'role:dispatcher',...(c.assignedDriver?['user:'+c.assignedDriver]:[])],o.status==='ACCEPTED'?'Hospital accepted the offer':'Hospital declined the offer',c._id);if(o.status==='REJECTED')await fallback(c,s);return view(c,q.user);}));}));
app.patch('/api/emergencies/:id/destination',wrap(async(q,r)=>{
  roles(q,'dispatcher','paramedic');
  r.json(await tx(async session=>{
    const item=await getCase(q,session);
    if(item.status!=='CONFIRMED'||!item.destination||!item.holdUntil||item.holdUntil<=Date.now())fail('No active hospital hold to confirm',409);
    if(!item.destinationConfirmedAt){
      item.destinationConfirmedAt=new Date();
      item.timeline.push({status:'DESTINATION_CONFIRMED',at:item.destinationConfirmedAt,actor:q.user._id});
      await item.save({session});
      await audit(session,q.user,'destination confirmed',item._id);
      await notify(session,['user:'+item.owner,'hospital:'+item.destination,...(item.assignedDriver?['user:'+item.assignedDriver]:[])],'Destination confirmed by dispatch',item._id);
    }
    return view(item,q.user);
  }));
}));
app.patch('/api/emergencies/:id/handover',wrap(async(q,r)=>{
  roles(q,'hospital','doctor');
  r.json(await tx(async session=>{
    const item=await getCase(q,session);
    if(item.destination!==q.user.hospital)fail('Forbidden',403);
    if(item.status!=='ARRIVED'&&!(item.status==='CLOSED'&&item.handoverAt))fail('Wait for the ambulance to arrive',409);
    if(!item.handoverAt){
      item.handoverAt=new Date();
      item.timeline.push({status:'HANDOVER_CONFIRMED',at:item.handoverAt,actor:q.user._id});
      await item.save({session});
      await audit(session,q.user,'hospital handover confirmed',item._id);
      await notify(session,['user:'+item.owner,'role:dispatcher',...(item.assignedDriver?['user:'+item.assignedDriver]:[])],'Hospital confirmed handover',item._id);
    }
    return view(item,q.user);
  }));
}));
app.patch('/api/emergencies/:id/status',wrap(async(q,r)=>{roles(q,'dispatcher','paramedic');r.json(await tx(async s=>{const c=await getCase(q,s),next=q.body.status;if(next==='EN_ROUTE'&&!destinationReady(c))fail('Confirm the destination before departure',409);if(next==='CLOSED'&&c.coordinationV2&&!c.handoverAt)fail('Receiving hospital must confirm handover',409);if(next==='EN_ROUTE'&&c.holdUntil&&c.holdUntil<=Date.now())fail('Resource hold expired; wait for reassignment',409);const allowed={CREATED:['CANCELLED','ESCALATED'],MATCHING:['CANCELLED','ESCALATED'],PENDING_CONFIRMATION:['CANCELLED','ESCALATED'],CONFIRMED:['EN_ROUTE','CANCELLED'],EN_ROUTE:['ARRIVED'],ARRIVED:['CLOSED']};if(!allowed[c.status]?.includes(next))fail('Invalid transition',409);if(['CANCELLED','CLOSED'].includes(next)&&c.destination){const h=await H.findById(c.destination).session(s);for(const k of types){const count=c.requirements[k]??0;h.reserved[k]=(h.reserved[k]??0)-count;if(next==='CANCELLED')h.available[k]=(h.available[k]??0)+count;
else{h.occupied??={};h.occupied[k]=(h.occupied[k]??0)+count;}}h.markModified('reserved');h.markModified('available');h.markModified('occupied');h.revision=(h.revision??0)+1;await h.save({session:s});}for(const o of c.offers)if(o.status==='PENDING')o.status='CANCELLED';c.markModified('offers');if(next==='EN_ROUTE'||next==='CANCELLED')c.holdUntil=undefined;event(c,next,q.user._id);await c.save({session:s});if(['CANCELLED','ESCALATED','CLOSED'].includes(next)&&c.vehicle)await dispatch.release(c._id,s);await audit(s,q.user,next,c._id);await notify(s,['user:'+c.owner,'role:dispatcher',...(c.assignedDriver?['user:'+c.assignedDriver]:[]),...(c.destination?['hospital:'+c.destination]:[])],'Case status · '+next,c._id);return c;}));}));
app.get('/api/emergencies/:id/route',wrap(async(q,r)=>{const c=await getCase(q);if(isHospitalStaff(q.user)&&c.destination!==q.user.hospital)fail('Forbidden',403);if(!destinationReady(c)||!['CONFIRMED','EN_ROUTE','ARRIVED','CLOSED'].includes(c.status))fail('No confirmed route',409);const h=await H.findById(c.destination);r.json({name:h.name,eta:h.eta,x:h.x,y:h.y,source:'Static schematic simulation; not road navigation'});}));app.get('/api/audit',wrap(async(q,r)=>{roles(q,'admin');r.json(await A.find().sort({at:-1}).limit(100));}));app.post('/api/nlp',wrap(async(q,r)=>{const t=q.body.text;if(typeof t!=='string'||t.length>500)fail('Invalid text');r.json({intent:classify(t),quantities:extract(t),warning:'Administrative text only; manually verify all extracted quantities.'});}));app.get('/api/ml',wrap(async(q,r)=>r.json(forecast([4,6,5,8,7,9,10]))));app.get('/api/dashboard/summary',wrap(async(q,r)=>{const cases=await C.find(scope(q.user));r.json({total:cases.length,confirmed:cases.filter(destinationReady).length,closed:cases.filter(c=>c.status==='CLOSED').length});}));app.post('/api/intake/preview',wrap(async(q,r)=>{
  roles(q,'dispatcher','paramedic');
  const text=q.body?.text;
  if(typeof text!=='string'||!text.trim()||text.length>500)fail('Enter up to 500 characters of synthetic information');
  r.json({...intake(text),suggestion:await classifyIntake(text)});
}));
app.get('/api/simulation/compare',wrap(async(q,r)=>r.json(compareRouting())));
app.get('/api/capacity-intelligence',wrap(async(q,r)=>{
  const hospitals=await H.find(isHospitalStaff(q.user)?{_id:q.user.hospital}:{}).select('name active available updatedAt').lean();
  r.json(capacityIntelligence(hospitals));
}));
app.get('/api/models/forecast/:hospital',rateLimit({windowMs:60000,limit:30}),wrap(async(q,r)=>{
  roles(q,'dispatcher','paramedic','hospital','doctor','admin');
  if(isHospitalStaff(q.user)&&q.params.hospital!==q.user.hospital)fail('Forbidden',403);
  const hospital=await H.findById(q.params.hospital).select('active updatedAt available').lean();
  if(!hospital)fail('Fictional hospital not found',404);
  const url=process.env.ML_SERVICE_URL || (process.env.NODE_ENV==='production'?'https://liferoute-ai-ml.onrender.com':undefined);
  r.json(await forecastForHospital(hospital,{url}));
}));
app.get('/api/demand-outlook',wrap(async(q,r)=>r.json(demandOutlook())));
app.post('/api/simulation/disaster',rateLimit({windowMs:60000,limit:4}),wrap(async(q,r)=>{
  roles(q,'dispatcher');
  const batchId=q.body?.batchId;
  if(typeof batchId!=='string'||!/^[0-9a-f-]{36}$/i.test(batchId))fail('Invalid simulation batch ID');
  r.json(await tx(async session=>{
    const ids=disasterCases.map((_,index)=>batchId.toLowerCase()+'-'+index);
    const existing=await C.find({_id:{$in:ids},owner:q.user._id}).session(session);
    if(existing.length===ids.length)return existing;
    const created=await C.create(disasterCases.map((item,index)=>({
      ...item,_id:ids[index],owner:q.user._id,status:'CREATED',offers:[],
      timeline:[{status:'CREATED',at:new Date(),actor:q.user._id}],createdAt:new Date(),
    })),{session});
    await audit(session,q.user,'disaster scenario created',batchId.toLowerCase());
    return created;
  }));
}));
const B = mongoose.model('BloodBank', schema({_id:String, inventory:{type:Map,of:Number}}));
const BR = mongoose.model('BloodRequest', schema({_id:String, owner:String, bank:String, group:String, units:Number, status:String, createdAt:Date}));
const bankDirectory = [
  {id:'north',name:'North Simulation Blood Bank',distance:4},
  {id:'central',name:'Central Simulation Blood Bank',distance:7},
];
const stock = {'O+':6,'O-':2,'A+':5,'A-':2,'B+':4,'B-':1,'AB+':3,'AB-':1};
await Promise.all([B.init(),BR.init()]);
if(process.env.SEED_DEMO==='true') {
  await Promise.all(bankDirectory.map(bank=>B.updateOne({_id:bank.id},{$setOnInsert:{inventory:stock}},{upsert:true})));
}
app.get('/api/bloodconnect',wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital','admin');
  const [inventory,requests]=await Promise.all([
    B.find().lean(),
    BR.find(q.user.role==='admin'?{}:{owner:q.user._id}).sort({createdAt:-1}).limit(50).lean(),
  ]);
  r.json({banks:bankDirectory.map(bank=>({...bank,inventory:inventory.find(row=>row._id===bank.id)?.inventory??{}})),requests});
}));
app.post('/api/bloodconnect',rateLimit({windowMs:60000,limit:12}),wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital');
  const {bank,group,units,id}=q.body??{};
  if(!bankDirectory.some(item=>item.id===bank)||typeof group!=='string'||!Object.hasOwn(stock,group)||!Number.isInteger(units)||units<1||units>10||typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id))fail('Invalid simulated blood request');
  r.status(201).json(await tx(async session=>{
    const existing=await BR.findOne({_id:id,owner:q.user._id}).session(session);
    if(existing)return existing;
    const path='inventory.'+group;
    const result=await B.updateOne({_id:bank,[path]:{$gte:units}},{$inc:{[path]:-units}},{session});
    if(!result.modifiedCount)fail('Insufficient inventory for that exact blood group',409);
    const [request]=await BR.create([{_id:id,owner:q.user._id,bank,group,units,status:'RESERVED',createdAt:new Date()}],{session});
    await audit(session,q.user,'synthetic blood reserved',id);
    await notify(session,['user:'+q.user._id,'role:admin'],'Simulated blood reserved',id);
    return request;
  }));
}));
const noticeSchema=schema({_id:String,audiences:[String],title:String,entity:String,createdAt:Date,readBy:[String]});
noticeSchema.index({audiences:1,createdAt:-1});
const Notice=mongoose.model('Notice',noticeSchema);
const Donor=mongoose.model('SimulationDonor',schema({_id:String,owner:String,group:String,zone:String,optedIn:Boolean,available:Boolean}));
await Promise.all([Notice.init(),Donor.init()]);
if(process.env.SEED_DEMO==='true'){
  const donors=[['D-101','O+','north',true,true],['D-102','O+','central',true,true],['D-103','O+','east',true,false],['D-104','O+','north',false,true],['D-105','A+','south',true,true],['D-106','O-','central',true,true]];
  await Promise.all(donors.map(([id,group,zone,optedIn,available])=>Donor.updateOne({_id:id},{$setOnInsert:{group,zone,optedIn,available}},{upsert:true})));
}
async function notify(session,audiences,title,entity){
  const notice={_id:randomUUID(),audiences,title,entity,createdAt:new Date(),readBy:[]};
  await Notice.create([notice],{session});
  queuedNotices.get(session).push(notice);
}
app.get('/api/notices',wrap(async(q,r)=>{
  const notices=await Notice.find({audiences:{$in:audienceFor(q.user)}}).sort({createdAt:-1}).limit(50).lean();
  r.json(notices.map(({_id,title,entity,createdAt,readBy})=>({_id,title,entity,createdAt,read:readBy.includes(q.user._id)})));
}));
app.patch('/api/notices/:id/read',wrap(async(q,r)=>{
  const result=await Notice.updateOne({_id:q.params.id,audiences:{$in:audienceFor(q.user)}},{$addToSet:{readBy:q.user._id}});
  if(!result.matchedCount)fail('Notification not found',404);
  r.json({read:true});
}));
app.post('/api/notices/demo',rateLimit({windowMs:60000,limit:6}),wrap(async(q,r)=>{
  await tx(session=>notify(session,['user:'+q.user._id],'Simulation alert received','demo'));
  r.status(201).json({sent:true});
}));
app.get('/api/donors/matches',wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital','admin');
  const {group,bank}=q.query;
  if(typeof group!=='string'||!Object.hasOwn(stock,group)||!bankDirectory.some(item=>item.id===bank))fail('Invalid group or bank');
  r.json(matchDonors(await Donor.find({group,optedIn:true,available:true}).lean(),group,bank));
}));
app.get('/api/donors/profile',wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital','donor');
  r.json(await Donor.findOne({owner:q.user._id}).select('group zone optedIn available').lean());
}));
app.put('/api/donors/profile',wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital','donor');
  const {group,zone,optedIn,available}=q.body??{};
  if(typeof group!=='string'||!Object.hasOwn(stock,group)||typeof zone!=='string'||!Object.hasOwn(donorZones,zone)||typeof optedIn!=='boolean'||typeof available!=='boolean')fail('Invalid fictional profile');
  const profile=await Donor.findOneAndUpdate({_id:'D-'+q.user._id},{$set:{owner:q.user._id,group,zone,optedIn,available:optedIn&&available}},{upsert:true,returnDocument:'after'}).select('group zone optedIn available').lean();
  r.json(profile);
}));
const SOS=mongoose.model('BloodSos',schema({_id:String,owner:String,bank:String,group:String,units:Number,status:String,alerted:[String],appointments:[Object],createdAt:Date}));
await SOS.init();
app.get('/api/blood-sos',wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital','doctor','admin','bank','donor');
  const {role,_id,hospital}=q.user;
  const filter=role==='admin'?{}:role==='bank'?{bank:hospital}:role==='donor'?{alerted:_id}:{owner:_id};
  const items=await SOS.find(filter).sort({createdAt:-1}).limit(40).lean();
  const inventory=role==='bank'?await B.findById(hospital).select('inventory').lean():null;
  r.json({banks:bankDirectory,inventory:inventory?.inventory,items:items.map(item=>sosProjection(item,role,_id))});
}));
app.post('/api/blood-sos',rateLimit({windowMs:60000,limit:10}),wrap(async(q,r)=>{
  roles(q,'dispatcher','hospital','doctor');
  const {bank,group,units,id}=q.body??{};
  if(!bankDirectory.some(entry=>entry.id===bank)||typeof group!=='string'||!Object.hasOwn(stock,group)||!Number.isInteger(units)||units<1||units>10||typeof id!=='string'||!/^[0-9a-f-]{36}$/i.test(id))fail('Invalid synthetic SOS');
  r.status(201).json(await tx(async session=>{
    const prior=await SOS.findOne({_id:id,owner:q.user._id}).session(session);
    if(prior)return sosProjection(prior,q.user.role,q.user._id);
    const [item]=await SOS.create([{_id:id,owner:q.user._id,bank,group,units,status:'AWAITING_BANK',createdAt:new Date()}],{session});
    await notify(session,['user:bank_'+bank],'New fictional Blood SOS',id);
    await audit(session,q.user,'blood SOS opened',id);
    return sosProjection(item,q.user.role,q.user._id);
  }));
}));
app.patch('/api/blood-sos/:id/bank',wrap(async(q,r)=>{
  roles(q,'bank');
  const decision=q.body?.decision;
  if(!['confirm-stock','alert-donors'].includes(decision))fail('Invalid response');
  r.json(await tx(async session=>{
    const item=await SOS.findOne({_id:q.params.id,bank:q.user.hospital}).session(session);
    if(!item)fail('SOS not found',404);
    if(item.status!=='AWAITING_BANK')fail('Bank response already recorded',409);
    if(decision==='confirm-stock'){
      const path='inventory.'+item.group;
      const stockChange=await B.updateOne({_id:item.bank,[path]:{$gte:item.units}},{$inc:{[path]:-item.units}},{session});
      if(!stockChange.modifiedCount)fail('Insufficient recorded stock; choose donor outreach',409);
      item.status='STOCK_RESERVED';
    }else{
      const profiles=await Donor.find({group:item.group,optedIn:true,available:true,owner:{$exists:true}}).session(session).lean();
      item.alerted=sosAudience(profiles,item.group,item.bank);
      if(!item.alerted.length)fail('No eligible opted-in fictional donor accounts',409);
      item.status='DONORS_ALERTED';
      await notify(session,item.alerted.map(id=>'user:'+id),'Fictional donation appointment available',item._id);
    }
    await item.save({session});
    await audit(session,q.user,item.status,item._id);
    await notify(session,['user:'+item.owner],'Blood SOS · '+item.status,item._id);
    return sosProjection(item,q.user.role,q.user._id);
  }));
}));
app.post('/api/blood-sos/:id/appointments',wrap(async(q,r)=>{
  roles(q,'donor');
  const window=q.body?.window;
  if(!['Morning','Afternoon','Evening'].includes(window))fail('Invalid appointment window');
  r.json(await tx(async session=>{
    const item=await SOS.findOne({_id:q.params.id,alerted:q.user._id,status:'DONORS_ALERTED'}).session(session);
    if(!item)fail('Appointment offer unavailable',404);
    const profile=await Donor.exists({owner:q.user._id,optedIn:true,available:true,group:item.group}).session(session);
    if(!profile)fail('An active fictional donor profile is required',403);
    if(!item.appointments.some(entry=>entry.donor===q.user._id)){
      item.appointments.push(newAppointment(q.user._id,window));
      await item.save({session});
      await notify(session,['user:bank_'+item.bank],'Fictional donor requested a screening appointment',item._id);
    }
    return sosProjection(item,q.user.role,q.user._id);
  }));
}));
app.patch('/api/blood-sos/:id/appointments/:appointment',wrap(async(q,r)=>{
  roles(q,'bank');
  r.json(await tx(async session=>{
    const item=await SOS.findOne({_id:q.params.id,bank:q.user.hospital,status:'DONORS_ALERTED'}).session(session);
    const appointment=item?.appointments.find(entry=>entry._id===q.params.appointment);
    if(!appointment)fail('Appointment not found',404);
    if(appointment.status==='REQUESTED'){
      const profile=await Donor.exists({owner:appointment.donor,optedIn:true,available:true,group:item.group}).session(session);
      if(!profile)fail('Donor opted out or is unavailable',409);
      appointment.status='SCREENING_SCHEDULED';
      item.markModified('appointments');
      await item.save({session});
      await notify(session,['user:'+appointment.donor,'user:'+item.owner],'Fictional screening appointment scheduled',item._id);
    }
    return sosProjection(item,q.user.role,q.user._id);
  }));
}));
let reconciling=false;
const holdMonitor=setInterval(async()=>{
  if(reconciling)return;
  reconciling=true;
  try{
    const overdue=await C.find({status:'PENDING_CONFIRMATION',offers:{$elemMatch:{status:'PENDING',expiresAt:{$lte:new Date()}}}}).select('_id').limit(25).lean();
    for(const {_id} of overdue)await tx(async session=>{
      const item=await C.findById(_id).session(session);
      if(item?.status==='PENDING_CONFIRMATION')await expire(item,session);
    });
    const expired=await C.find({status:'CONFIRMED',holdUntil:{$lte:new Date()}}).select('_id').limit(25).lean();
    for(const {_id} of expired)await tx(async session=>expireHold(await C.findById(_id).session(session),session));
  }catch(error){console.error('Hold reconciliation failed:',error.message);}
  finally{reconciling=false;}
},15000);
holdMonitor.unref();
const dispatch=installDispatch(app,{mongoose,User:U,Case:C,tx,notify,audit,roles,fail,wrap,demoPassword:DEMO_PASSWORD,hashPassword:bcrypt.hash});
await dispatch.ready;
const server=createServer(app);
const io=attachRealtime(server,{
  authenticate:async (_token,headers)=>{
    const expected=process.env.APP_ORIGIN || (process.env.NODE_ENV==='production'?'https://':'http://')+headers.host;
    if(!sameOrigin(headers.origin,expected,headers['sec-fetch-site']))return null;
    return sessions.identity(headers.cookie);
  },
  loadTrip:async(user,id)=>{
    const filter=tripScope(user);
    if(!filter)return null;
    const item=await C.findOne({_id:id,...filter,status:{$in:['EN_ROUTE','ARRIVED','CLOSED']}}).select('destination status timeline').lean();
    if(!item?.destination)return null;
    const hospital=await H.findById(item.destination).select('x y eta').lean();
    const started=item.timeline.find(entry=>entry.status==='EN_ROUTE');
    if(!hospital||!started)return null;
    const duration=Math.max(12000,hospital.eta*3000);
    return {id,eta:hospital.eta,duration,destination:[hospital.x,hospital.y],departure:item.status==='EN_ROUTE'?new Date(started.at).getTime():0};
  },
});
app.use('/api',(q,r)=>r.status(404).json({error:'Not found'}));app.use(express.static(resolve('client/dist')));app.get('*',(q,r)=>r.sendFile(resolve('client/dist/index.html')));app.use((e,q,r,n)=>{console.error(e.message);r.status(e.status||500).json({error:e.status?e.message:'Server error; verify MongoDB replica set and retry'});});server.listen(process.env.PORT||4000,()=>console.log('LifeRoute API ready'));for(const signal of ['SIGTERM','SIGINT'])process.once(signal,()=>{clearInterval(holdMonitor);io.disconnectSockets(true);server.close(async()=>{await mongoose.disconnect();process.exit(0);});setTimeout(()=>process.exit(1),10000).unref();});
