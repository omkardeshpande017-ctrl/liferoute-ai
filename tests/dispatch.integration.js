import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { setTimeout as wait } from 'node:timers/promises';
import { MongoClient } from 'mongodb';
import { io } from 'socket.io-client';

const uri=process.env.TEST_MONGO_URI;
if(!uri || !/^mongodb:\/\/(?:localhost|127\.0\.0\.1):\d+\/liferoute_[a-z0-9_]+\?replicaSet=[a-z0-9]+$/i.test(uri))throw Error('Use a dedicated localhost liferoute_* replica-set database.');
const base='http://127.0.0.1:39421';
const password='local-test-only-please-rotate';
const processHandle=spawn(process.execPath,['server/index.js'],{env:{
  ...process.env,PORT:'39421',MONGO_URI:uri,JWT_SECRET:'integration-only-random-placeholder-sign-key',DEMO_PASSWORD:password,
  SEED_DEMO:'true',NODE_ENV:'test',APP_ORIGIN:base,
},stdio:['ignore','pipe','pipe']});
const log=[];
processHandle.stdout.on('data',data=>log.push(String(data)));
processHandle.stderr.on('data',data=>log.push(String(data)));
let socket;

async function request(path,{method='GET',payload,cookie,status=200,origin}={}){
  const headers={...(cookie?{Cookie:cookie}:{}),...(payload!==undefined?{'Content-Type':'application/json'}:{}),...(origin?{Origin:origin}:{})};
  const response=await fetch(base+path,{method,headers,body:payload!==undefined?JSON.stringify(payload):undefined});
  const body=await response.json();
  assert.equal(response.status,status,`${method} ${path}: ${JSON.stringify(body)}`);
  return {body,headers:response.headers};
}

async function login(username,secret=password){
  const result=await request('/api/auth/login',{method:'POST',payload:{username,password:secret}});
  assert.ok(result.headers.get('set-cookie').includes('HttpOnly'));
  assert.ok(result.headers.get('set-cookie').includes('SameSite=Strict'));
  assert.equal(result.body.token,undefined);
  return result.headers.get('set-cookie').split(';')[0];
}

async function poll(action,predicate,seconds=40){
  const end=Date.now()+seconds*1000;
  let error;
  while(Date.now()<end){
    try{const result=await action();if(predicate(result))return result;}catch(failure){error=failure;}
    await wait(250);
  }
  throw error??Error('Timed out waiting for integration workflow');
}

try{
  await poll(()=>request('/healthz'),result=>result.body.ready,45);
  const unauthorized=await request('/api/fleet',{status:401});
  assert.equal(unauthorized.body.error,'Unauthorized');
  const citizenName='qa_'+randomUUID().slice(0,8);
  const citizenPassword='citizen-test-password-12';
  const registration=await request('/api/auth/register',{method:'POST',status:201,payload:{username:citizenName,password:citizenPassword,role:'patient'}});
  const citizen=await login(citizenName,citizenPassword);
  const dispatcher=await login('dispatcher');
  const ambulance=await login('ambulance07');
  const doctor=await login('doctor_citycare');
  const hospital=await login('citycare');
  const otherHospital=await login('lifeline');
  const admin=await login('admin');
  await request('/api/admin/accounts',{cookie:dispatcher,status:403});
  const office='qa_' + randomUUID().slice(0,8);
  const email=office+'@example.invalid';
  const staff=await request('/api/admin/accounts',{method:'POST',cookie:admin,status:201,payload:{username:office,email,role:'hospital',hospital:'citycare'}});
  await request('/api/auth/login',{method:'POST',status:401,payload:{username:email,password:staff.body.temporaryPassword}});
  await request('/api/admin/accounts/'+office+'/activation',{method:'PATCH',cookie:admin,payload:{active:true}});
  const emailSession=await login(email,staff.body.temporaryPassword);
  await request('/api/admin/accounts/'+office+'/activation',{method:'PATCH',cookie:admin,payload:{active:false}});
  await request('/api/hospitals',{cookie:emailSession,status:401});
  assert.equal((await request('/api/admin/overview',{cookie:admin})).body.hospitals.length,10);


  await request('/api/incidents',{method:'POST',cookie:citizen,status:403,origin:'https://example.invalid',payload:{}});
  await request('/api/fleet',{cookie:citizen,status:403});
  const incidentId=randomUUID();
  const incident={id:incidentId,zone:'north',category:'cardiac',consent:true};
  await request('/api/incidents',{method:'POST',cookie:citizen,status:201,payload:incident});
  await request('/api/incidents',{method:'POST',cookie:citizen,status:201,payload:incident});
  assert.equal((await request('/api/incidents',{cookie:citizen})).body.length,1);
  assert.ok((await request('/api/notices',{cookie:dispatcher})).body.some(item=>item.entity===incidentId));
  assert.equal((await request('/api/fleet',{cookie:dispatcher})).body.length,15);
  assert.equal((await request('/api/hospitals',{cookie:dispatcher})).body.length,10);

  const requirements={icu_bed:1,ventilator:1,blood_unit:0};
  const {body:vehicles}=await request('/api/incidents/'+incidentId+'/recommend',{method:'POST',cookie:dispatcher,payload:{requirements}});
  assert.ok(vehicles.some(unit=>unit.id==='AMB-07'));
  assert.ok(vehicles.every(unit=>unit.equipment.includes('ventilator')));
  const assignment=await request('/api/incidents/'+incidentId+'/assign',{method:'POST',cookie:dispatcher,status:201,payload:{vehicleId:'AMB-07',capability:'cardiac',severity:'high',requirements}});
  const caseId=assignment.body.caseId;
  await request('/api/incidents/'+incidentId+'/assign',{method:'POST',cookie:dispatcher,status:409,payload:{vehicleId:'AMB-07',capability:'cardiac',severity:'high',requirements}});
  assert.ok((await request('/api/emergencies',{cookie:ambulance})).body.some(item=>item._id===caseId));
  assert.ok((await request('/api/patient/cases',{cookie:citizen})).body.some(item=>item._id===caseId&&!item.requirements));
  await request('/api/emergencies/'+caseId,{cookie:otherHospital,status:404});

  const {body:initial}=await request('/api/hospitals',{cookie:hospital});
  await request('/api/hospitals/citycare/resources',{method:'PATCH',cookie:doctor,payload:{expectedRevision:initial[0].revision,available:{...initial[0].available,icu_bed:1}}});
  await request('/api/hospitals/citycare/resources',{method:'PATCH',cookie:doctor,status:409,payload:{expectedRevision:initial[0].revision,available:initial[0].available}});

  socket=io(base,{extraHeaders:{Cookie:doctor},transports:['websocket'],reconnection:false,timeout:4000});
  await Promise.race([once(socket,'connect'),once(socket,'connect_error').then(([error])=>Promise.reject(error))]);
  const notice=once(socket,'notice:new');
  const {body:classification}=await request('/api/intake/preview',{method:'POST',cookie:dispatcher,payload:{text:'Stroke team requested for facial droop'}});
  assert.equal(classification.suggestion.category,'stroke');
  assert.match(classification.suggestion.source,process.env.ML_SERVICE_TOKEN?/FastAPI/:/fallback/);
  const {body:matching}=await request('/api/matching/'+caseId,{method:'POST',cookie:dispatcher});
  assert.equal(matching.find(row=>row.hospital==='citycare').eligible,true);
  assert.ok(matching.filter(row=>row.eligible).length<=3);
  assert.match(matching.find(row=>row.hospital==='citycare').engine,process.env.ML_SERVICE_TOKEN?/FastAPI/:/Local/);
  await request('/api/emergencies',{method:'POST',cookie:dispatcher,status:400,payload:{capability:'cardiac',severity:'high',pickup:'Invalid intake exercise',requirements,details:{oxygenSaturation:115}}});
  const {body:offered}=await request('/api/cases/'+caseId+'/offers',{method:'POST',cookie:dispatcher,payload:{hospital:'citycare'}});
  const offer=offered.offers.find(item=>item.status==='PENDING');
  assert.equal((await Promise.race([notice,wait(4000).then(()=>{throw Error('Missing Socket.IO alert');})]))[0].entity,caseId);
  await request('/api/offers/'+offer.id+'/response',{method:'POST',cookie:otherHospital,status:404,payload:{response:'accept'}});

  const second=await request('/api/emergencies',{method:'POST',cookie:dispatcher,payload:{capability:'cardiac',severity:'high',pickup:'Second fictional case',requirements}});
  const {body:secondOffer}=await request('/api/cases/'+second.body._id+'/offers',{method:'POST',cookie:dispatcher,payload:{hospital:'citycare'}});
  const parallel=await Promise.all([offer.id,secondOffer.offers[0].id].map(id=>fetch(base+'/api/offers/'+id+'/response',{
    method:'POST',headers:{Cookie:doctor,'Content-Type':'application/json'},body:JSON.stringify({response:'accept'}),
  })));
  assert.deepEqual(parallel.map(item=>item.status).sort(),[200,409]);
  const winner=parallel[0].ok?caseId:second.body._id;
  const loser=winner===caseId?second.body._id:caseId;
  const winnerOffer=winner===caseId?offer.id:secondOffer.offers[0].id;
  await request('/api/offers/'+winnerOffer+'/response',{method:'POST',cookie:doctor,payload:{response:'accept'}});
  const {body:reserved}=await request('/api/hospitals',{cookie:hospital});
  assert.equal(reserved[0].available.icu_bed,0);
  assert.equal(reserved[0].reserved.icu_bed,1);
  if(winner!==caseId){
    await request('/api/emergencies/'+winner+'/status',{method:'PATCH',cookie:dispatcher,payload:{status:'CANCELLED'}});
    await request('/api/offers/'+offer.id+'/response',{method:'POST',cookie:doctor,payload:{response:'accept'}});
  }else{
    await request('/api/emergencies/'+loser+'/status',{method:'PATCH',cookie:dispatcher,payload:{status:'CANCELLED'}});
  }

  await request('/api/emergencies/'+caseId+'/route',{cookie:ambulance,status:409});
  await request('/api/emergencies/'+caseId+'/status',{method:'PATCH',cookie:ambulance,status:409,payload:{status:'EN_ROUTE'}});
  await request('/api/emergencies/'+caseId+'/destination',{method:'PATCH',cookie:doctor,status:403});
  await request('/api/emergencies/'+caseId+'/destination',{method:'PATCH',cookie:dispatcher});
  const {body:route}=await request('/api/emergencies/'+caseId+'/route',{cookie:ambulance});
  assert.equal(route.name,'CityCare');
  assert.equal((await request('/api/patient/cases',{cookie:citizen})).body.find(item=>item._id===caseId).destination.name,'CityCare');
  assert.equal((await request('/api/emergencies/'+caseId,{cookie:doctor})).body.status,'CONFIRMED');
  for(const status of ['EN_ROUTE','ARRIVED'])await request('/api/emergencies/'+caseId+'/status',{method:'PATCH',cookie:ambulance,payload:{status}});
  await request('/api/emergencies/'+caseId+'/status',{method:'PATCH',cookie:ambulance,status:409,payload:{status:'CLOSED'}});
  await request('/api/emergencies/'+caseId+'/handover',{method:'PATCH',cookie:doctor});
  await request('/api/emergencies/'+caseId+'/status',{method:'PATCH',cookie:ambulance,payload:{status:'CLOSED'}});
  assert.equal((await request('/api/fleet',{cookie:ambulance})).body[0].caseId,undefined);
  assert.equal((await request('/api/hospitals',{cookie:hospital})).body[0].reserved.icu_bed,0);
  assert.equal((await request('/api/hospitals',{cookie:hospital})).body[0].occupied.icu_bed,1);
  assert.equal((await request('/api/patient/cases',{cookie:citizen})).body.find(item=>item._id===caseId).status,'CLOSED');
  assert.equal((await request('/api/dashboard/summary',{cookie:dispatcher})).body.closed,1);

  const fallback=await request('/api/emergencies',{method:'POST',cookie:dispatcher,payload:{capability:'cardiac',severity:'high',pickup:'Fallback exercise',requirements,autoFallback:true}});
  const {body:lf}=await request('/api/cases/'+fallback.body._id+'/offers',{method:'POST',cookie:dispatcher,payload:{hospital:'lifeline'}});
  await request('/api/offers/'+lf.offers[0].id+'/response',{method:'POST',cookie:otherHospital,payload:{response:'reject',reason:'Capacity unavailable'}});
  const {body:reassigned}=await request('/api/emergencies/'+fallback.body._id,{cookie:dispatcher});
  assert.ok(reassigned.offers.some(item=>item.status==='PENDING'&&item.hospital!=='lifeline'));
  assert.equal(reassigned.offers.find(item=>item.status==='REJECTED').reason,'Capacity unavailable');

  const expiry=await request('/api/emergencies',{method:'POST',cookie:dispatcher,payload:{capability:'cardiac',severity:'high',pickup:'Expired hold exercise',requirements}});
  const {body:expiryOffer}=await request('/api/cases/'+expiry.body._id+'/offers',{method:'POST',cookie:dispatcher,payload:{hospital:'lifeline'}});
  await request('/api/offers/'+expiryOffer.offers[0].id+'/response',{method:'POST',cookie:otherHospital,payload:{response:'accept'}});
  const before=(await request('/api/hospitals',{cookie:otherHospital})).body[0];
  const db=new MongoClient(uri);
  try{await db.db().collection('cases').updateOne({_id:expiry.body._id},{$set:{holdUntil:new Date(Date.now()-1000)}});}
  finally{await db.close();}
  await request('/api/emergencies/'+expiry.body._id+'/status',{method:'PATCH',cookie:dispatcher,status:409,payload:{status:'EN_ROUTE'}});
  await poll(()=>request('/api/emergencies/'+expiry.body._id,{cookie:dispatcher}),result=>result.body.status==='MATCHING',20);
  const after=(await request('/api/hospitals',{cookie:otherHospital})).body[0];
  const late=await request('/api/emergencies',{method:'POST',cookie:dispatcher,payload:{capability:'cardiac',severity:'high',pickup:'Offer timeout exercise',requirements}});
  const {body:lateOffer}=await request('/api/cases/'+late.body._id+'/offers',{method:'POST',cookie:dispatcher,payload:{hospital:'lifeline'}});
  const timeoutDb=new MongoClient(uri);
  try{await timeoutDb.db().collection('cases').updateOne({_id:late.body._id},{$set:{'offers.0.expiresAt':new Date(Date.now()-1000)}});}
  finally{await timeoutDb.close();}
  await request('/api/offers/'+lateOffer.offers[0].id+'/response',{method:'POST',cookie:otherHospital,status:409,payload:{response:'accept'}});
  await poll(()=>request('/api/emergencies/'+late.body._id,{cookie:dispatcher}),result=>result.body.status==='MATCHING',22);

  assert.equal(after.available.icu_bed,before.available.icu_bed+1);
  assert.equal(after.reserved.icu_bed,before.reserved.icu_bed-1);

  const forecast=await request('/api/models/forecast/citycare',{cookie:doctor});
  assert.match(forecast.body.source,process.env.ML_SERVICE_TOKEN?/FastAPI/:/fallback/);
  await request('/api/models/forecast/lifeline',{cookie:doctor,status:403});
  const changedPassword='new-citizen-password';
  await request('/api/auth/reset',{method:'POST',payload:{username:citizenName,password:changedPassword,recoveryKey:registration.body.recoveryKey}});
  await request('/api/incidents',{cookie:citizen,status:401});
  await login(citizenName,changedPassword);
  await request('/api/auth/logout',{method:'POST',cookie:dispatcher});
  await request('/api/fleet',{cookie:dispatcher,status:401});
  console.log('PASS: cookie and email auth, staff activation and isolation, citizen SOS, Python classification/ranking, doctor Socket.IO alert, concurrent last-bed acceptance, destination gate, hospital handover, fallback, timeout, hold expiry and recovery.');
}catch(error){
  console.error(log.join('').slice(-5000));
  throw error;
}finally{
  socket?.disconnect();
  if(processHandle.exitCode===null){
    processHandle.kill('SIGTERM');
    await Promise.race([once(processHandle,'exit'),wait(5000)]);
    if(processHandle.exitCode===null)processHandle.kill('SIGKILL');
  }
}
