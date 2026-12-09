import { jsPDF } from 'jspdf'
import { autoTable } from 'jspdf-autotable'

type Report = { report: string; model: string; count: number; generatedAt: string }
const navy = '#172b42'
const ink = '#26384b'
const clean = (s: string) => s.replace(/\*\*|`/g, '').replace(/[–—]/g, '-').replace(/[“”]/g, '"').replace(/[‘’]/g, "'")
const cells = (s: string) => s.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map(x => clean(x.trim()))
const separator = (s: string) => cells(s).every(x => /^:?-{2,}:?$/.test(x))

export function exportCloudReport({ report, model, count, generatedAt }: Report) {
  const doc = new jsPDF({ unit: 'mm', format: 'a4' })
  const left = 17, width = 176, bottom = 279
  let y = 20
  const page = () => { doc.addPage(); y = 20 }
  const room = (n: number) => { if (y + n > bottom) page() }
  function paragraph(raw: string, size = 10, bold = false, gap = 3, literal = false) {
    doc.setFont(literal ? 'courier' : 'helvetica', bold ? 'bold' : 'normal'); doc.setFontSize(size); doc.setTextColor(ink)
    const lines = doc.splitTextToSize(literal ? raw : clean(raw), width) as string[]
    const step = size * 0.46
    for (const line of lines) { room(step); doc.text(line, left, y); y += step }
    y += gap
  }
  function heading(s: string, size = 13) { room(16); y += 3; paragraph(s, size, true, 4) }
  function table(head: string[], body: string[][]) {
    room(18)
    autoTable(doc, { startY: y, head: [head], body, theme: 'grid', margin: { left, right: left, top: 18, bottom: 18 }, tableWidth: width, styles: { font: 'helvetica', fontSize: 8.5, cellPadding: 2.4, overflow: 'linebreak', lineColor: [207, 216, 226], lineWidth: 0.15, textColor: [38, 56, 75] }, headStyles: { fillColor: [23, 43, 66], textColor: [255,255,255] }, alternateRowStyles: { fillColor: [245,248,251] }, showHead: 'everyPage', rowPageBreak: 'avoid', didParseCell: data => { if (data.section === 'body') { const s = String(data.cell.raw); if (s === 'PASS') data.cell.styles.textColor = [22, 101, 52]; if (s === 'FAIL') data.cell.styles.textColor = [185, 28, 28]; } } })
    y = (doc as jsPDF & {lastAutoTable: {finalY: number}}).lastAutoTable.finalY + 7
  }
  doc.setFillColor(navy); doc.rect(0, 0, 210, 66, 'F')
  doc.setTextColor('#ffffff'); doc.setFont('helvetica','bold'); doc.setFontSize(30); doc.text('CLOUDOPS',left,25)
  doc.setFontSize(17); doc.text('Informe técnico de seguridad',left,39); doc.setFontSize(13); doc.text('TI3062-16 | Auditoría e incidentes',left,50)
  y = 79
  paragraph(`Fecha: ${new Date(generatedAt).toLocaleString('es-CL')}`)
  paragraph(`Modelo: ${model} | Incidentes analizados: ${count}`)
  paragraph('Repositorio: github.com/FFranco-Ramirez/ti3062-16')
  heading('Alcance y topología lógica')
  // Known project architecture, not inferred by the model.
  const box = (x: number, yy: number, w: number, h: number, label: string[]) => {
    doc.setFillColor('#f1f5f9'); doc.setDrawColor('#94a3b8'); doc.roundedRect(x,yy,w,h,2,2,'FD'); doc.setTextColor(navy); doc.setFont('helvetica','normal'); doc.setFontSize(9); label.forEach((t,i)=>doc.text(t,x+w/2,yy+5+i*4.3,{align:'center'}))
  }
  room(120); const top = y
  box(65,top,80,15,['Cliente / administrador','HTTPS y SSH autorizado'])
  box(17,top+25,84,20,['Cloudflare Pages','Gestor / portal (pendiente)'])
  box(109,top+25,84,20,['AWS | Internet Gateway','Subred pública'])
  box(109,top+55,84,29,['WEB-16 | 10.16.1.39','Nginx / React / Go','UFW / auditd / recolector','API local 8080'])
  box(17,top+55,84,29,['BD-16 | 10.16.2.44','Subred privada / PostgreSQL','UFW / auditd','EBS + LUKS /respaldos'])
  box(109,top+94,84,16,['API Claude (externa)','Análisis de evidencia'])
  doc.setDrawColor('#64748b');doc.setLineWidth(.5);doc.line(105,top+15,151,top+25);doc.line(105,top+15,59,top+25);doc.line(151,top+45,151,top+55);doc.line(101,top+68,109,top+68);doc.line(151,top+84,151,top+94)
  doc.setTextColor(ink);doc.setFontSize(8);doc.text('PostgreSQL 5432/TLS y SSH 22 interno',105,top+90,{align:'center'})
  y = top+116; paragraph('Topología documentada del proyecto; rutas, Security Groups y zonas se verifican con evidencia de AWS.',9)
  page(); heading('Análisis y resultados', 17)
  const lines = report.replace(/\r\n/g,'\n').split('\n')
  for (let i=0; i<lines.length;) {
    const line=lines[i].trim()
    if (!line || /^-{3,}$/.test(line)) { i++; continue }
    if (line.startsWith('|') && i+1<lines.length && lines[i+1].trim().startsWith('|') && separator(lines[i+1])) {
      const head=cells(line), body:string[][]=[]; i+=2
      while(i<lines.length && lines[i].trim().startsWith('|')) {const row=cells(lines[i]);if(row.length===head.length)body.push(row);else body.push([row.join(' / '),...Array(Math.max(0,head.length-1)).fill('')]);i++}
      table(head,body);continue
    }
    if (/^#{1,6}\s+/.test(line)) heading(line.replace(/^#+\s+/,''),line.startsWith('###')?11:13)
    else if (/^PARTE [A-Z]\.|^\d+\.\s+[^.]{1,85}$/.test(line)) heading(line,12)
    else if (/^(Comando ejecutado:|Código de retorno:|STDOUT:|STDERR:)/.test(line)) paragraph(line, 8, false, 1.3, true)
    else paragraph(line)
    i++
  }
  for(let n=1;n<=doc.getNumberOfPages();n++){doc.setPage(n);doc.setDrawColor('#cbd5e1');doc.line(left,284,193,284);doc.setFont('helvetica','normal');doc.setFontSize(8);doc.setTextColor('#64748b');doc.text('CloudOps | TI3062-16',left,289);doc.text(`Página ${n} de ${doc.getNumberOfPages()}`,193,289,{align:'right'})}
  doc.save(`Informe_CloudOps_${new Date().toISOString().slice(0,10)}.pdf`)
}
