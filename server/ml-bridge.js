import { capacityIntelligence } from './capacity-ml.js';

export async function forecastForHospital(hospital, { url, fetcher=fetch, timeout=5000 }={}) {
  if (url) {
    try {
      const endpoint = new URL('/v1/forecast/'+encodeURIComponent(hospital._id),url);
      const response = await fetcher(endpoint,{signal:AbortSignal.timeout(timeout)});
      if(response.ok){
        const data=await response.json();
        if(data.dataset==='synthetic'&&data.hospital===hospital._id&&Array.isArray(data.forecast)&&data.forecast.length&&data.forecast.every(item=>
          typeof item.resource==='string'&&Number.isFinite(item.estimate)&&Array.isArray(item.range)&&item.range.length===2&&item.range.every(Number.isFinite)
          &&Number.isFinite(item.test_mae)&&Number.isFinite(item.weekly_baseline_mae)&&Number.isFinite(item.interval_coverage))){
          return {...data,source:'FastAPI · persisted Random Forest'};
        }
      }
    }catch{}
  }
  const [report]=capacityIntelligence([hospital]);
  return {hospital:hospital._id,version:'local-seasonal-v1',dataset:'synthetic',source:'Local fallback · seasonal model',forecast:report.items.map(item=>({
    resource:item.resource,estimate:item.estimate,range:item.range,test_mae:item.meanAbsoluteError,weekly_baseline_mae:item.baselineError,
  }))};
}
