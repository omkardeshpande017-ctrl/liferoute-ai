import express from 'express';
import swagger from 'swagger-ui-dist';

const routes={
  '/api/public/simulation':{get:['Public synthetic hospital simulation',false]},
  '/api/auth/login':{post:['Start an HTTP-only session',false]},
  '/api/auth/register':{post:['Register a citizen or donor',false]},
  '/api/auth/reset':{post:['Rotate password using a one-time recovery key',false]},
  '/api/auth/session':{get:['Read current session']},
  '/api/auth/password':{patch:['Change current password and revoke other sessions']},
  '/api/auth/logout':{post:['Revoke current session']},
  '/api/admin/overview':{get:['Read admin hospital, dispatcher and case totals']},
  '/api/admin/accounts':{get:['List manageable demo accounts'],post:['Provision a scoped demo account']},
  '/api/admin/accounts/{id}/activation':{patch:['Enable or disable a demo account']},
  '/api/admin/accounts/{id}/recovery':{post:['Issue a short-lived recovery key']},
  '/api/admin/hospitals/{id}':{put:['Create or update fictional hospital metadata']},
  '/api/incidents':{get:['Read permitted synthetic SOS incidents'],post:['Citizen files a consented synthetic SOS']},
  '/api/incidents/{id}/recommend':{post:['Dispatcher ranks available ambulances']},
  '/api/incidents/{id}/assign':{post:['Dispatcher creates case and reserves an available vehicle']},
  '/api/fleet':{get:['Read visible demonstration fleet']},
  '/api/intake/preview':{post:['Review a fictional description using NLP and extract explicit resource quantities']},
  '/api/emergencies/{id}/destination':{patch:['Dispatch approves the destination after receiving a hospital hold']},
  '/api/emergencies/{id}/handover':{patch:['Receiving hospital records handover after arrival']},
  '/api/hospitals':{get:['Read scoped hospital inventory']},
  '/api/hospitals/{id}/resources':{patch:['Verify inventory with expected revision']},
  '/api/emergencies':{get:['List permitted cases'],post:['Create an authorized simulation case']},
  '/api/emergencies/{id}':{get:['Read scoped case']},
  '/api/emergencies/{id}/status':{patch:['Progress authorized case through handoff']},
  '/api/emergencies/{id}/route':{get:['Read confirmed synthetic route']},
  '/api/matching/{id}':{post:['Rank eligible hospitals and record exclusion reasons']},
  '/api/cases/{id}/offers':{post:['Dispatch sends a hospital offer']},
  '/api/offers/{id}/response':{post:['Hospital or doctor responds and atomically reserves inventory']},
  '/api/patient/cases':{get:['Patient or family reads explicitly linked case milestones']},
  '/api/blood-sos':{get:['Read role-scoped blood SOS queue'],post:['Open a fictional blood SOS request']},
  '/api/notices':{get:['Read permitted notifications']},
  '/api/models/forecast/{hospital}':{get:['Get an advisory forecast from the ML service or local fallback']},
};

const payloads={
  '/api/intake/preview':{text:'Fictional cardiac transfer requiring two ICU beds'},
  '/api/auth/login':{username:'patient01',password:'<demo password>'},
  '/api/auth/register':{username:'fictional_citizen',password:'<12 or more characters>',role:'patient'},
  '/api/auth/reset':{username:'fictional_citizen',password:'<new password>',recoveryKey:'<UUID recovery key>'},
  '/api/incidents':{id:'<UUID>',zone:'north',category:'cardiac',consent:true},
  '/api/incidents/{id}/recommend':{requirements:{ventilator:1}},
  '/api/incidents/{id}/assign':{vehicleId:'AMB-07',capability:'cardiac',severity:'high',requirements:{icu_bed:1,ventilator:1}},
  '/api/hospitals/{id}/resources':{available:{icu_bed:4,ventilator:3,blood_unit:4},expectedRevision:0},
  '/api/cases/{id}/offers':{hospital:'citycare'},
  '/api/offers/{id}/response':{response:'accept'},
  '/api/emergencies/{id}/status':{status:'EN_ROUTE'},
};

export function mountApiDocs(app){
  const paths=Object.fromEntries(Object.entries(routes).map(([path,methods])=>[path,Object.fromEntries(Object.entries(methods).map(([method,[summary,requiresSession=true]])=>{
    const pathParameter=path.match(/\{(\w+)\}/)?.[1];
    return [method,{
      summary,security:requiresSession?[{cookieSession:[]}]:[],
      ...(pathParameter?{parameters:[{name:pathParameter,in:'path',required:true,schema:{type:'string'}}]}:{}),
      ...(method!=='get'&&payloads[path]?{requestBody:{required:true,content:{'application/json':{schema:{type:'object'},example:payloads[path]}}}}:{}),
      responses:{200:{description:'Successful response'},201:{description:'Created'},400:{description:'Invalid request'},401:{description:'Authentication required'},403:{description:'Forbidden'},409:{description:'State conflict'}},
    }];
  }))]));
  app.get('/api/openapi.json',(_req,res)=>res.json({
    openapi:'3.0.3',
    info:{title:'LifeRoute AI simulation API',version:'2.2.0',description:'Same-origin cookie-authenticated coordination API for synthetic records.'},
    components:{securitySchemes:{cookieSession:{type:'apiKey',in:'cookie',name:'__Host-liferoute_session'}}},
    paths,
  }));
  app.use('/api-docs/assets',express.static(swagger.getAbsoluteFSPath(),{index:false}));
  app.get('/api-docs/init.js',(_req,res)=>res.type('js').send("window.ui=SwaggerUIBundle({url:'/api/openapi.json',dom_id:'#swagger-ui',supportedSubmitMethods:[]});"));
  app.get('/api-docs',(_req,res)=>res.type('html').send('<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>LifeRoute API documentation</title><link rel="stylesheet" href="/api-docs/assets/swagger-ui.css"></head><body><main id="swagger-ui"></main><script src="/api-docs/assets/swagger-ui-bundle.js"></script><script src="/api-docs/init.js"></script></body></html>'));
}
