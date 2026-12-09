import { exportCloudReport } from './reportPdf'
import SecurityChecksPanel from './SecurityChecksPanel'
import { useState } from 'react'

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

  function downloadReport() { if (!report) return; exportCloudReport({ report, model, count, generatedAt }) }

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