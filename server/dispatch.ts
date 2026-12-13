import { randomUUID } from 'node:crypto';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { types } from './engine.js';

export const zones = {
  central: [0.02, 0.02], north: [0.02, 0.06], east: [0.07, 0.02],
  south: [0.02, -0.03], west: [-0.03, 0.02],
} as const;

const zone = z.enum(['central','north','east','south','west']);
const category = z.enum(['general','cardiac','trauma']);
const reportInput = z.object({ id:z.string().uuid(), zone, category, consent:z.literal(true) }).strict();
const dispatchInput = z.object({
  vehicleId:z.string().regex(/^AMB-\d{2}$/),
  capability:category,
  severity:z.enum(['low','medium','high']),
  requirements:z.partialRecord(z.enum(types as [string,...string[]]), z.number().int().min(0).max(20)),
}).strict();

const equipment = new Map([['oxygen_unit','oxygen'],['ventilator','ventilator']]);

export function requiredEquipment(requirements: Record<string,number>): string[] {
  return [...equipment].flatMap(([key,item]) => requirements[key] > 0 ? [item] : []);
}

function geoDistance(from: readonly number[], to: readonly number[]) {
  const radians = Math.PI / 180;
  const dLat = (to[1] - from[1]) * radians;
  const dLng = (to[0] - from[0]) * radians;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(from[1] * radians) * Math.cos(to[1] * radians) * Math.sin(dLng / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(a)));
}

export function fleetRecommendations(fleet, pickup: keyof typeof zones, requirements: Record<string,number>) {
  const needed = requiredEquipment(requirements);
  return fleet.filter(unit => unit.active && !unit.caseId && needed.every(item => unit.equipment.includes(item))).map(unit => {
    const distanceKm = Math.round(geoDistance(zones[pickup], unit.location.coordinates) * 10) / 10;
    return { id:unit._id, type:unit.type, equipment:unit.equipment, distanceKm, etaMinutes:Math.max(1,Math.ceil(distanceKm * 2)), zone:unit.zone };
  }).sort((a,b) => a.etaMinutes - b.etaMinutes || a.distanceKm - b.distanceKm || a.id.localeCompare(b.id));
}

export const fleetFixtures = Array.from({length:15},(_,index)=>{
  const slug=String(index+1).padStart(2,'0');
  const sector=(Object.keys(zones) as (keyof typeof zones)[])[index%5];
  const coordinates=zones[sector].map((value, axis)=>value + (axis===0?1:-1)*Math.floor(index/5)*0.006);
  return {_id:'AMB-'+slug,driver:'ambulance'+slug,zone:sector,location:{type:'Point',coordinates},type:index%3===0?'Advanced support':'Basic support',equipment:index%3===0?['oxygen','ventilator']:['oxygen'],active:true};
});

export function installDispatch(app,{mongoose,User,Case,tx,notify,audit,roles,fail,wrap,demoPassword,hashPassword}) {
  const fleetSchema=new mongoose.Schema({_id:String,driver:{type:String,index:true},zone:String,type:String,equipment:[String],active:Boolean,caseId:String,location:{type:{type:String},coordinates:[Number]}},{versionKey:false});
  fleetSchema.index({location:'2dsphere'});
  const incidentSchema=new mongoose.Schema({_id:String,owner:String,zone:String,category:String,caseId:String,consentedAt:Date,createdAt:Date},{versionKey:false});
  incidentSchema.index({owner:1,createdAt:-1});
  incidentSchema.index({caseId:1,createdAt:-1});
  const Fleet=mongoose.model('Ambulance',fleetSchema);
  const Incident=mongoose.model('EmergencyIncident',incidentSchema);

  function parse(schema,input){
    const parsed=schema.safeParse(input);
    if(!parsed.success)fail('Invalid fictional incident or assignment input');
    return parsed.data;
  }

  async function seed(){
    await Promise.all([Fleet.init(),Incident.init()]);
    if(process.env.SEED_DEMO!=='true')return;
    const existing=new Set(await User.find({_id:{$in:fleetFixtures.map(unit=>unit.driver)}}).distinct('_id'));
    const missing=fleetFixtures.filter(unit=>!existing.has(unit.driver));
    if(missing.length){
      const password=await hashPassword(demoPassword,10);
      await User.bulkWrite(missing.map(unit=>({updateOne:{filter:{_id:unit.driver},update:{$setOnInsert:{role:'paramedic',password}},upsert:true}})));
    }
    await Fleet.bulkWrite(fleetFixtures.map(({_id,...fields})=>({updateOne:{filter:{_id},update:{$setOnInsert:fields},upsert:true}})));
  }

  app.get('/api/incidents',wrap(async(req,res)=>{
    roles(req,'patient','dispatcher','admin');
    const query=req.user.role==='patient'?{owner:req.user._id}:{};
    const items=await Incident.find(query).sort({createdAt:-1}).limit(40).lean();
    const cases=await Case.find({_id:{$in:items.map(item=>item.caseId).filter(Boolean)}}).select('status').lean();
    const states=new Map(cases.map(item=>[item._id,item.status]));
    res.json(items.map(({_id,zone,category,createdAt,caseId})=>({_id,zone,category,createdAt,caseId,status:states.get(caseId) ?? 'AWAITING_DISPATCH'})));
  }));

  app.post('/api/incidents',rateLimit({windowMs:60000,limit:5,message:{error:'Too many fictional SOS requests.'}}),wrap(async(req,res)=>{
    roles(req,'patient');
    const {id,zone,category}=parse(reportInput,req.body);
    const data=await tx(async session=>{
      const existing=await Incident.findOne({_id:id,owner:req.user._id}).session(session);
      if(existing)return {_id:existing._id,status:existing.caseId?'Assigned':'AWAITING_DISPATCH'};
      const [incident]=await Incident.create([{_id:id,owner:req.user._id,zone,category,consentedAt:new Date(),createdAt:new Date()}],{session});
      await audit(session,req.user,'synthetic incident received',id);
      await notify(session,['role:dispatcher'],'New fictional citizen SOS',id);
      return {_id:incident._id,status:'AWAITING_DISPATCH'};
    });
    res.status(201).json(data);
  }));

  app.get('/api/fleet',wrap(async(req,res)=>{
    roles(req,'dispatcher','admin','paramedic');
    const filter=req.user.role==='paramedic'?{driver:req.user._id}:{};
    const fleet=await Fleet.find(filter).select('_id zone type equipment active caseId location').sort({_id:1}).limit(50).lean();
    res.json(fleet.map(unit=>({...unit,coordinates:unit.location.coordinates,location:undefined})));
  }));

  app.post('/api/incidents/:id/recommend',wrap(async(req,res)=>{
    roles(req,'dispatcher');
    const incident=await Incident.findOne({_id:req.params.id,caseId:null}).lean();
    if(!incident)fail('Incident is unavailable',404);
    const requirements=parse(dispatchInput.shape.requirements,req.body?.requirements);
    const fleet=await Fleet.find({active:true,caseId:null,location:{$near:{$geometry:{type:'Point',coordinates:zones[incident.zone]},$maxDistance:30000}}}).limit(40).lean();
    res.json(fleetRecommendations(fleet,incident.zone,requirements));
  }));

  app.post('/api/incidents/:id/assign',wrap(async(req,res)=>{
    roles(req,'dispatcher');
    const {vehicleId,capability,severity,requirements}=parse(dispatchInput,req.body);
    const result=await tx(async session=>{
      const incident=await Incident.findById(req.params.id).session(session);
      if(!incident)fail('Incident not found',404);
      if(incident.caseId)fail('Incident is already assigned',409);
      const id=randomUUID();
      const needed=requiredEquipment(requirements);
      const unit=await Fleet.findOneAndUpdate({_id:vehicleId,active:true,caseId:null,...(needed.length?{equipment:{$all:needed}}:{})},{$set:{caseId:id}},{session,returnDocument:'after'});
      if(!unit)fail('Vehicle became unavailable or lacks required equipment',409);
      const [created]=await Case.create([{
        _id:id,owner:req.user._id,patient:incident.owner,assignedDriver:unit.driver,vehicle:unit._id,
        pickup:'Fictional '+incident.zone+' sector',capability,severity,coordinationV2:true,status:'CREATED',offers:[],
        requirements:Object.fromEntries(types.map(key=>[key,requirements[key]??0])),
        timeline:[{status:'CREATED',actor:req.user._id,at:new Date()}],createdAt:new Date(),
      }],{session});
      incident.caseId=created._id;
      await incident.save({session});
      await audit(session,req.user,'synthetic ambulance assigned',created._id);
      await notify(session,['user:'+unit.driver],'Ambulance dispatched to a fictional incident',created._id);
      return {caseId:created._id,vehicle:unit._id};
    });
    res.status(201).json(result);
  }));

  async function release(caseId,session){
    await Fleet.updateOne({caseId},{$unset:{caseId:1}},{session});
  }
  return { ready:seed(), release };
}
