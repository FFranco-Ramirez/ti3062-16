import { useCallback, useEffect, useState } from 'react'
import { apiRequest } from '../lib/api'

type Command = {command:string;exit_code:number;stdout:string;stderr:string}
type Check = {commands?:Command[];id:string;name:string;status:string;evidence:string;framework:string}
type Host = {host:string;observed_at:string;fresh:boolean;checks:Check[];error?:string}
export default function SecurityChecksPanel() {
  const [hosts,setHosts]=useState<Host[]>([])
  const [error,setError]=useState('')
  const [busy,setBusy]=useState(false)
  const refresh=useCallback(async()=>{
    setBusy(true)
    try {const data=await apiRequest<{hosts:Host[]}>('/api/ai/security-checks');setHosts(data.hosts);setError('')}
    catch(e){setError(e instanceof Error?e.message:'Evidencia no disponible')}
    finally{setBusy(false)}
  },[])
  useEffect(()=>{void refresh();const id=window.setInterval(()=>void refresh(),60000);return()=>window.clearInterval(id)},[refresh])
  const labels:Record<string,string>={PASS:'Conforme',FAIL:'No conforme',MANUAL:'Manual',ERROR:'Error',STALE:'Desactualizada'}
  return <section className="panel" style={{marginBottom:20,padding:20}}>
    <div className="panel-header"><div><h2>Auditoría técnica de seguridad</h2><p>Evidencia de los servidores · recolección cada 5 minutos</p></div><button className="button-secondary" disabled={busy} onClick={()=>void refresh()}>{busy?'Actualizando…':'Actualizar evidencia'}</button></div>
    {error&&<p role="alert">{error}</p>}
    {hosts.map(h=><details key={h.host} open style={{margin:'16px 0'}}><summary style={{cursor:'pointer',fontWeight:700}}>{h.host.toUpperCase()} · {h.fresh?`${h.checks.filter(c=>c.status==='PASS').length} controles conformes`:(h.error||'Sin evidencia reciente')}</summary>
    {h.fresh&&<p style={{fontSize:12}}>Medición: {new Date(h.observed_at).toLocaleString('es-CL')}</p>}
    <div style={{overflowX:'auto'}}><table style={{width:'100%',borderCollapse:'collapse',fontSize:13}}><thead><tr><th align="left">Control</th><th align="left">Resultado</th><th align="left">Evidencia</th></tr></thead><tbody>{h.checks.map(c=><tr key={c.id} style={{borderTop:'1px solid #64748b55'}}><td style={{padding:'9px 6px'}}>{c.id} · {c.name}</td><td style={{padding:'9px 6px',fontWeight:600}}>{labels[c.status]||c.status}</td><td style={{padding:'9px 6px'}}>{c.evidence}<br/><small>{c.framework}</small>{!!c.commands?.length && <details style={{marginTop:8}}><summary style={{cursor:'pointer'}}>Comandos y salida real ({c.commands.length})</summary>{c.commands.map((t,i)=><div key={i} style={{marginTop:8}}><pre style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere',fontSize:12}}>{`$ ${t.command}\nCódigo: ${t.exit_code}\nSTDOUT:\n${t.stdout||'(sin salida)'}\nSTDERR:\n${t.stderr||'(sin salida)'}`}</pre></div>)}</details>}</td></tr>)}</tbody></table></div></details>)}
    <p style={{fontSize:12}}>Los controles manuales y desactualizados no cuentan como aprobados. Actualizar evidencia consulta la última medición; no ejecuta comandos privilegiados desde el navegador.</p>
  </section>
}
