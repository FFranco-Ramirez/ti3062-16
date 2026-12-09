import SecurityChecksPanel from './SecurityChecksPanel'
import { useState } from 'react'
import { jsPDF } from 'jspdf'
import {
  FileText,
  Sparkles,
  Download,
  RefreshCw,
  AlertTriangle,
} from 'lucide-react'
import { apiRequest, type Session } from '../lib/api'
import './ReportsPage.css'
interface ReportResponse {
  report: string
  model: string
  incident_count: number
  generated_at: string
}
export default function ReportsPage({ session }: { session: Session }) {
  const [report, setReport] = useState('')
  const [count, setCount] = useState(0)
  const [model, setModel] = useState('')
  const [generatedAt, setGeneratedAt] = useState('')
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')
  async function generateReport() {
    setLoading(true)
    setError('')
    try {
      const result = await apiRequest<ReportResponse>(
        '/api/ai/reports',
        {
          method: 'POST',
          headers: {
            'X-CSRF-Token': session.csrfToken,
          },
          body: JSON.stringify({}),
        },
      )
      setReport(result.report)
      setCount(result.incident_count)
      setModel(result.model)
      setGeneratedAt(result.generated_at)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el informe.',
      )
    } finally {
      setLoading(false)
    }
  }

  function downloadReport() {
    if (!report.trim()) return

    try {
      const pdf = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: 'a4',
      })

      const margin = 18
      const pageWidth = pdf.internal.pageSize.getWidth()
      const pageHeight = pdf.internal.pageSize.getHeight()
      const contentWidth = pageWidth - margin * 2

      let y = 48

      const cleanText = (text: string) =>
        text
          .replace(/\u2022/g, '-')
          .replace(/[–—]/g, '-')
          .replace(/[^\u0000-\u00FF]/g, '')

      pdf.setProperties({
        title: 'Informe CloudOps',
        author: 'CloudOps',
        subject: 'Analisis de incidentes informaticos',
      })

      // Encabezado
      pdf.setFillColor(20, 37, 59)
      pdf.rect(0, 0, pageWidth, 38, 'F')

      pdf.setTextColor(255, 255, 255)
      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(19)
      pdf.text('CLOUDOPS', margin, 16)

      pdf.setFontSize(12)
      pdf.text('Informe de analisis de incidentes', margin, 26)

      // Metadatos
      pdf.setTextColor(45, 55, 72)
      pdf.setFontSize(9)

      const date = new Date(generatedAt)
      const dateText = Number.isNaN(date.getTime())
        ? new Date().toLocaleString('es-CL')
        : date.toLocaleString('es-CL')

      const metadata = [
        `Fecha: ${dateText}`,
        `Modelo: ${model}`,
        `Incidentes analizados: ${count}`,
      ]

      metadata.forEach((item) => {
        pdf.setFont('helvetica', 'normal')
        pdf.text(cleanText(item), margin, y)
        y += 6
      })

      y += 5
      pdf.setDrawColor(210, 220, 230)
      pdf.line(margin, y, pageWidth - margin, y)
      y += 10

      pdf.setFont('helvetica', 'bold')
      pdf.setFontSize(13)
      pdf.text('ANALISIS Y RESULTADOS', margin, y)
      y += 10

      // Contenido del informe
      const paragraphs = report.replace(/\r\n/g, '\n').split('\n')

      for (const paragraph of paragraphs) {
        let text = paragraph.trim()

        if (!text) {
          y += 3
          continue
        }

        let fontSize = 10
        let fontStyle: 'normal' | 'bold' = 'normal'

        if (/^#{1,6}\s/.test(text)) {
          text = text.replace(/^#{1,6}\s*/, '')
          fontSize = 12
          fontStyle = 'bold'
          y += 2
        }

        if (/^[-*]\s/.test(text)) {
          text = '- ' + text.replace(/^[-*]\s*/, '')
        }

        text = text
          .replace(/\*\*(.*?)\*\*/g, '$1')
          .replace(/\*(.*?)\*/g, '$1')
          .replace(/`([^`]+)`/g, '$1')

        const lines = pdf.splitTextToSize(
          cleanText(text),
          contentWidth,
        )

        pdf.setFont('helvetica', fontStyle)
        pdf.setFontSize(fontSize)
        pdf.setTextColor(45, 55, 72)

        for (const line of lines) {
          if (y > pageHeight - 22) {
            pdf.addPage()
            y = 20
          }

          pdf.text(line, margin, y)
          y += fontSize * 0.5 + 1
        }

        y += 2
      }

      // Numeracion de paginas
      const totalPages = pdf.getNumberOfPages()

      for (let page = 1; page <= totalPages; page++) {
        pdf.setPage(page)

        pdf.setDrawColor(210, 220, 230)
        pdf.line(margin, pageHeight - 14, pageWidth - margin, pageHeight - 14)

        pdf.setFont('helvetica', 'normal')
        pdf.setFontSize(8)
        pdf.setTextColor(120, 130, 145)

        pdf.text('CloudOps | Gestion de incidentes TI', margin, pageHeight - 9)
        pdf.text(
          `Pagina ${page} de ${totalPages}`,
          pageWidth - margin,
          pageHeight - 9,
          { align: 'right' },
        )
      }

      const filename = `Informe_CloudOps_${new Date()
        .toISOString()
        .slice(0, 10)}.pdf`

      pdf.save(filename)
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : 'No se pudo generar el PDF.',
      )
    }
  }

  return (
    <div className="ai-report-page">
      <div className="workspace-header">
        <div>
          <h1>Informes con inteligencia artificial</h1>
          <p>
            Análisis automatizado de incidentes mediante Claude Haiku 5.5.
          </p>
        </div>
        <button
          type="button"
          className="button-primary"
          onClick={() => void generateReport()}
          disabled={loading}
        >
          {loading
            ? <RefreshCw size={17} className="spin" />
            : <Sparkles size={17} />}
          {loading ? 'Analizando...' : 'Generar informe'}
        </button>
      </div>
      {error && (
        <div className="alert-message error-message" role="alert">
          <AlertTriangle size={18} />
          {error}
        </div>
      )}
      <SecurityChecksPanel />
      <section className="panel ai-report-panel">
        <div className="panel-header">
          <div>
            <h2>Informe técnico de seguridad e incidentes</h2>
            <p>Generación basada en los últimos 100 registros de PostgreSQL.</p>
          </div>
          <FileText size={23} />
        </div>
        {!report ? (
          <div className="ai-report-empty">
            <Sparkles size={34} />
            <h3>Informe pendiente de generación</h3>
            <p>
              Claude analizará los incidentes registrados y preparará
              un informe ejecutivo con hallazgos y recomendaciones.
            </p>
          </div>
        ) : (
          <>
            <div className="ai-report-meta">
              <span>Registros analizados: {count}</span>
              <span>Modelo: {model}</span>
              <span>
                Generado: {new Date(generatedAt).toLocaleString('es-CL')}
              </span>
            </div>
            <pre className="ai-report-content">{report}</pre>
            <div className="ai-report-actions">
              <button
                type="button"
                className="button-secondary"
                onClick={downloadReport}
              >
                <Download size={16} />
                Exportar PDF
              </button>
            </div>
          </>
        )}
      </section>
    </div>
  )
}