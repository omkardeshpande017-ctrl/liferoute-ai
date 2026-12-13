import React, { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';
import type { Api } from './Accounts';

type Hospital = { _id:string; name:string };
type Forecast = {
  source:string; version:string;
  forecast:{resource:string;estimate:number;range:[number,number];test_mae:number;weekly_baseline_mae:number;interval_coverage?:number}[];
};

export function ModelForecast({api,hospitals,account}:{api:Api;hospitals:Hospital[];account:string}){
  const [hospital,setHospital]=useState('');
  const selected=hospitals.find(item=>item._id===hospital)??hospitals[0];
  const query=useQuery({
    queryKey:['ml-forecast',account,selected?._id],
    queryFn:()=>api<Forecast>('/models/forecast/'+selected?._id),
    enabled:!!selected,
    staleTime:30000,
  });
  return <section className="panel">
    <h2>Demand model insights</h2>
    <p>Next-day estimates use synthetic demand history. These estimates are for planning and do not change hospital eligibility or reserve capacity.</p>
    <label>Fictional hospital<select value={selected?._id??''} onChange={event=>setHospital(event.target.value)}>{hospitals.map(item=><option key={item._id} value={item._id}>{item.name}</option>)}</select></label>
    <button onClick={()=>query.refetch()} disabled={!selected||query.isFetching}>Refresh model</button>
    {query.isFetching&&<p role="status">Fetching model results…</p>}
    {query.error&&<p role="alert" className="error">{query.error.message}</p>}
    {query.data&&<>
      <p><strong>{query.data.source}</strong> · {query.data.version}</p>
      <div className="forecast-chart" aria-label="Chart of forecast demand and interval upper bounds">
        <ResponsiveContainer width="100%" height={265}>
          <BarChart data={query.data.forecast.map(item=>({resource:item.resource.replaceAll('_',' '),estimate:item.estimate,upper:item.range[1]}))}>
            <CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="resource" /><YAxis allowDecimals={false}/><Tooltip/><Legend/>
            <Bar dataKey="estimate" name="Estimated requests" fill="#087f82" /><Bar dataKey="upper" name="Interval upper bound" fill="#83b7c3" />
          </BarChart>
        </ResponsiveContainer>
      </div>
      <div className="readiness-table"><table><thead><tr><th>Resource</th><th>Estimate</th><th>Range</th><th>Holdout MAE</th><th>Baseline MAE</th><th>Holdout coverage</th></tr></thead>
        <tbody>{query.data.forecast.map(row=><tr key={row.resource}><th>{row.resource.replaceAll('_',' ')}</th><td>{row.estimate}</td><td>{row.range.join('–')}</td><td>{row.test_mae}</td><td>{row.weekly_baseline_mae}</td><td>{row.interval_coverage===undefined?'—':Math.round(row.interval_coverage*100)+'%'}</td></tr>)}</tbody></table></div>
    </>}
  </section>;
}
