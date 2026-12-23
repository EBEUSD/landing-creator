import { useState, useEffect, useRef } from 'react'
import { ref as storageRef, uploadBytes, getDownloadURL } from 'firebase/storage'
import { storage } from '../firebase'
import PlaceholderBlock from './PlaceholderBlock'
import CanvasItemNotes from './CanvasItemNotes'
import { normalizeNotes } from './CanvasItemNotes'
import ExportComponentModal from './ExportComponentModal'

export function autoBarText(item) {
  const parts = [item.label || item.name]
  if (item.variantName !== 'Completo') parts.push(`— ${item.variantName}`)
  parts.push(`/// ${item.width}x${item.height}`)
  if (item.widthMb) parts.push(`- ${item.widthMb}x${item.heightMb}mb`)
  return parts.join(' ')
}

function compressImage(file, maxWidth = 1400, quality = 0.78) {
  return new Promise((resolve) => {
    const reader = new FileReader()
    reader.onload = (e) => {
      const img = new Image()
      img.onload = () => {
        const scale = Math.min(1, maxWidth / img.width)
        const w = Math.round(img.width * scale)
        const h = Math.round(img.height * scale)
        const canvas = document.createElement('canvas')
        canvas.width = w; canvas.height = h
        canvas.getContext('2d').drawImage(img, 0, 0, w, h)
        resolve(canvas.toDataURL('image/jpeg', quality))
      }
      img.src = e.target.result
    }
    reader.readAsDataURL(file)
  })
}

const BORDER_COLORS = [
  '#6366f1', '#f59e0b', '#10b981', '#ef4444', '#8b5cf6',
  '#06b6d4', '#f97316', '#ec4899', '#14b8a6', '#84cc16',
  '#3b82f6', '#e11d48', '#a3e635', '#fb923c', '#a78bfa',
]

const STATUS_ORDER = ['eliminar', 'por-hacer', 'programado', 'listo-no-subido']
const STATUS_CHIP = {
  'eliminar':        { label: 'Eliminar',    bg: '#ef4444', text: '#fff' },
  'por-hacer':       { label: 'Por hacer',   bg: '#facc15', text: '#713f12' },
  'programado':      { label: 'Programado',  bg: '#3b82f6', text: '#fff' },
  'listo-no-subido': { label: 'No subido',   bg: '#f97316', text: '#fff' },
}

function getDominantStatus(notes) {
  const rows = normalizeNotes(notes)
  for (const s of STATUS_ORDER) {
    const count = rows.filter(r => r.status === s).length
    if (count > 0) return { ...STATUS_CHIP[s], count, key: s }
  }
  return null
}

// Imágenes por componente. "Preview" es una referencia chica; "Mockup" es el
// diseño de cómo tiene que verse, así que se guarda con más resolución.
const IMG_KINDS = {
  referenceImg: { title: 'Imagen de referencia', folder: 'ref-images', prefix: '', maxWidth: 1400, quality: 0.78 },
  mockupImg:    { title: 'Mockup (diseño de cómo tiene que verse)', folder: 'ref-images', prefix: 'mockup-', maxWidth: 2600, quality: 0.9 },
}

function RefImgModal({ item, field = 'referenceImg', storeId, onClose, onSave, onRemove }) {
  const kind = IMG_KINDS[field]
  const current = item[field] || null
  const fileInputRef = useRef(null)
  const [preview, setPreview] = useState(current)
  const [loading, setLoading] = useState(false)

  const handleFile = async (file) => {
    if (!file || !file.type.startsWith('image/')) return
    setLoading(true)
    const compressed = await compressImage(file, kind.maxWidth, kind.quality)
    setPreview(compressed)
    setLoading(false)
  }

  const handleSave = async () => {
    if (!preview || preview === current) return
    if (preview.startsWith('data:')) {
      setLoading(true)
      try {
        const res = await fetch(preview)
        const blob = await res.blob()
        // Nombre único por subida: nunca se pisa un archivo que use otro proyecto.
        const imgRef = storageRef(storage, `${kind.folder}/${storeId}/${kind.prefix}${item.instanceId}-${crypto.randomUUID()}.jpg`)
        await uploadBytes(imgRef, blob)
        const url = await getDownloadURL(imgRef)
        onSave(url)
      } catch {
        onSave(preview)
      } finally {
        setLoading(false)
      }
    } else {
      onSave(preview)
    }
    onClose()
  }

  return (
    <div className="refimg-overlay" onMouseDown={e => e.target === e.currentTarget && onClose()}>
      <div className="refimg-modal">
        <div className="refimg-modal__head">
          <span className="refimg-modal__title">{kind.title}</span>
          <span className="refimg-modal__sub">{item.label || item.name}</span>
          <button className="refimg-modal__close" onClick={onClose}>✕</button>
        </div>
        <div
          className={`refimg-modal__body${preview ? ' refimg-modal__body--has-img' : ''}`}
          onDragOver={e => { e.preventDefault(); e.dataTransfer.dropEffect = 'copy' }}
          onDrop={e => { e.preventDefault(); handleFile(e.dataTransfer.files[0]) }}
          onClick={() => !preview && fileInputRef.current?.click()}
        >
          {loading ? <span className="refimg-modal__hint">Procesando...</span>
            : preview ? (
              <img className="refimg-modal__img" src={preview} alt={kind.title}
                title={preview.startsWith('data:') ? undefined : 'Abrir en tamaño real'}
                style={preview.startsWith('data:') ? undefined : { cursor: 'zoom-in' }}
                onClick={() => !preview.startsWith('data:') && window.open(preview, '_blank', 'noopener')} />
            )
            : (
              <div className="refimg-modal__empty">
                <svg width="36" height="36" viewBox="0 0 24 24" fill="none">
                  <rect x="3" y="3" width="18" height="18" rx="2" stroke="currentColor" strokeWidth="1.4" strokeDasharray="3 2"/>
                  <path d="M3 16l5-5 4 4 3-3 6 6" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round"/>
                  <circle cx="8.5" cy="8.5" r="1.5" fill="currentColor"/>
                </svg>
                <span>Arrastrá una imagen o hacé clic para seleccionar</span>
              </div>
            )}
        </div>
        <input ref={fileInputRef} type="file" accept="image/*" style={{ display: 'none' }}
          onChange={e => handleFile(e.target.files[0])} />
        <div className="refimg-modal__actions">
          {preview && <button className="btn-ghost" onClick={() => fileInputRef.current?.click()}>Cambiar imagen</button>}
          {current && <button className="btn-ghost refimg-modal__btn-remove" onClick={() => { onRemove(); onClose() }}>Quitar</button>}
          <button className="btn-primary" onClick={handleSave} disabled={!preview || preview === current || loading}>
            {loading ? 'Subiendo...' : 'Guardar'}
          </button>
        </div>
      </div>
    </div>
  )
}

const ZOOM_MIN = 0.2
const ZOOM_MAX = 1
const ZOOM_STEP = 0.05

export default function Canvas({ items, fullscreen, compact, onSetCompact, miniZoom = 0.35, onZoomChange, storeId, onRemove, onDuplicate, onMove, onUpdateLabel, onUpdateBarText, onUpdateDims, onUpdateNotes, onDropAdd }) {
  const [editingId, setEditingId]         = useState(null)
  const [editValue, setEditValue]         = useState('')
  const [barEditingId, setBarEditingId]   = useState(null)
  const [barEditValue, setBarEditValue]   = useState('')
  const [refImgItem, setRefImgItem]       = useState(null)
  const [exportItem, setExportItem]       = useState(null)
  const [previewOpenId, setPreviewOpenId] = useState(null)
  const [collapsedIds, setCollapsedIds]   = useState(() => {
    try {
      const stored = JSON.parse(localStorage.getItem(`canvas-collapsed-${storeId}`) || '[]')
      return new Set(Array.isArray(stored) ? stored : [])
    } catch { return new Set() }
  })
  const [commentOpenIds, setCommentOpenIds] = useState(new Set())

  const [paletteDragOver, setPaletteDragOver] = useState(false)

  useEffect(() => {
    localStorage.setItem(`canvas-collapsed-${storeId}`, JSON.stringify([...collapsedIds]))
  }, [collapsedIds, storeId])

  const toggleCollapse = (id) => setCollapsedIds(prev => {
    const next = new Set(prev)
    next.has(id) ? next.delete(id) : next.add(id)
    return next
  })

  const openComment = (id) => setCommentOpenIds(prev => new Set([...prev, id]))
  const closeCommentIfEmpty = (id, value) => {
    if (!value) setCommentOpenIds(prev => { const n = new Set(prev); n.delete(id); return n })
  }

  const startEdit = (item) => { setEditingId(item.instanceId); setEditValue(item.label || item.name) }
  const commitEdit = (instanceId) => {
    const item = items.find(i => i.instanceId === instanceId)
    onUpdateLabel(instanceId, editValue.trim() || item?.name || '')
    setEditingId(null)
  }
  const handleKeyDown = (e, instanceId) => {
    if (e.key === 'Enter') commitEdit(instanceId)
    if (e.key === 'Escape') setEditingId(null)
  }
  const startBarEdit = (item) => { setBarEditingId(item.instanceId); setBarEditValue(item.customBarText ?? autoBarText(item)) }
  const commitBarEdit = (instanceId) => {
    const item = items.find(i => i.instanceId === instanceId)
    onUpdateBarText(instanceId, barEditValue.trim() || autoBarText(item))
    setBarEditingId(null)
  }
  const handleBarKeyDown = (e, instanceId) => {
    if (e.key === 'Enter') commitBarEdit(instanceId)
    if (e.key === 'Escape') setBarEditingId(null)
  }

  const handlePaletteDragOver = (e) => {
    if (!e.dataTransfer.types.includes('application/landing-creator')) return
    e.preventDefault(); e.dataTransfer.dropEffect = 'copy'; setPaletteDragOver(true)
  }
  const handlePaletteDragLeave = (e) => { if (!e.currentTarget.contains(e.relatedTarget)) setPaletteDragOver(false) }
  const handlePaletteDrop = (e) => {
    e.preventDefault(); setPaletteDragOver(false)
    try { const { category, variant } = JSON.parse(e.dataTransfer.getData('application/landing-creator')); onDropAdd(category, variant) } catch {}
  }

  if (items.length === 0) {
    return (
      <div className={`canvas-empty${paletteDragOver ? ' canvas-empty--dragover' : ''}`}
        onDragOver={handlePaletteDragOver} onDragLeave={handlePaletteDragLeave} onDrop={handlePaletteDrop}>
        <svg width="40" height="40" viewBox="0 0 40 40" fill="none">
          <rect x="4" y="4" width="32" height="32" rx="3" stroke="currentColor" strokeWidth="1.5" strokeDasharray="4 3" />
          <path d="M20 14v12M14 20h12" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
        </svg>
        <p>Agregá componentes desde el panel izquierdo</p>
      </div>
    )
  }

  return (
    <>
      <div
        className={`canvas-scroll${fullscreen ? ' canvas-scroll--fullscreen' : ''}${paletteDragOver ? ' canvas-scroll--dragover' : ''}`}
        onDragOver={handlePaletteDragOver} onDragLeave={handlePaletteDragLeave} onDrop={handlePaletteDrop}
      >
        <div
          className={`canvas-page${fullscreen ? ' canvas-page--fullscreen' : ''}${compact ? ' canvas-page--compact' : ''}`}
          style={fullscreen ? { '--mini-zoom': miniZoom } : undefined}
        >
          {items.map((item, index) => {
            const isCollapsed = collapsedIds.has(item.instanceId)
            const collapsed = isCollapsed
            const status = getDominantStatus(item.notes)
            const showComment = !!item.comment || commentOpenIds.has(item.instanceId)

            return (
              <div
                key={item.instanceId}
                id={`ci-${item.instanceId}`}
                className={`canvas-item${collapsed ? ' canvas-item--collapsed' : ''}${barEditingId === item.instanceId ? ' canvas-item--editing' : ''}`}
                style={{ '--item-color': BORDER_COLORS[index % BORDER_COLORS.length] }}
              >
                {fullscreen && (
                  <div className="canvas-item__mini-badge">
                    <span className="canvas-item__mini-num">{index + 1}</span>
                    <button
                      className="canvas-item__mini-move"
                      onClick={() => onMove(index, -1)}
                      disabled={index === 0}
                      title="Subir"
                    >↑</button>
                    <button
                      className="canvas-item__mini-move"
                      onClick={() => onMove(index, 1)}
                      disabled={index === items.length - 1}
                      title="Bajar"
                    >↓</button>
                  </div>
                )}
                {!fullscreen && (
                  <div className="canvas-item__bar">
                    <button
                      className="canvas-item__collapse-btn"
                      onClick={() => {
                        if (compact) onSetCompact(false)
                        if (!compact || isCollapsed) toggleCollapse(item.instanceId)
                      }}
                    >
                      {isCollapsed || compact ? 'Mostrar componente' : 'Ocultar componente'}
                    </button>

                    <div className="canvas-item__name-wrap">
                      <span className="canvas-item__name" onClick={() => startBarEdit(item)}>
                        {item.customBarText ?? autoBarText(item)}
                      </span>
                      {barEditingId === item.instanceId && (
                        <input
                          className="canvas-item__label-input"
                          value={barEditValue}
                          onChange={e => setBarEditValue(e.target.value)}
                          onBlur={() => commitBarEdit(item.instanceId)}
                          onKeyDown={e => handleBarKeyDown(e, item.instanceId)}
                          onMouseDown={e => e.stopPropagation()}
                          size={Math.max(24, (barEditValue?.length || 0) + 2)}
                          draggable={false}
                          autoFocus
                        />
                      )}
                    </div>

                    {status && (
                      <span className="canvas-item__status-chip"
                        style={{ background: status.bg, color: status.text }}>
                        {status.label}: {status.count}
                      </span>
                    )}

                    <div className="canvas-item__actions">
                      <button
                        className={`canvas-item__btn canvas-item__btn--preview${item.referenceImg ? ' canvas-item__btn--preview-set' : ''}`}
                        onClick={() => setRefImgItem({ item, field: 'referenceImg' })}
                        onMouseEnter={() => item.referenceImg && setPreviewOpenId(item.instanceId)}
                        onMouseLeave={() => setPreviewOpenId(null)}
                        title={item.referenceImg ? 'Ver / cambiar imagen de referencia' : 'Cargar imagen de referencia'}
                      >
                        {item.referenceImg ? '● Preview' : 'Preview'}
                      </button>
                      <button
                        className={`canvas-item__btn canvas-item__btn--preview${item.mockupImg ? ' canvas-item__btn--preview-set' : ''}`}
                        onClick={() => setRefImgItem({ item, field: 'mockupImg' })}
                        title={item.mockupImg ? 'Ver / cambiar mockup' : 'Cargar mockup (diseño de cómo tiene que verse)'}
                      >
                        {item.mockupImg ? '● Mockup' : 'Mockup'}
                      </button>
                      <button className="canvas-item__btn" onClick={() => onMove(index, -1)} disabled={index === 0} title="Subir">↑</button>
                      <button className="canvas-item__btn" onClick={() => onMove(index, 1)} disabled={index === items.length - 1} title="Bajar">↓</button>
                      <button className="canvas-item__btn" onClick={() => onDuplicate(item.instanceId)} title="Duplicar">⎘</button>
                      <button className="canvas-item__btn canvas-item__btn--preview" onClick={() => setExportItem(item)} title="Exportar a otro proyecto">⇪ Exportar</button>
                      <button className="canvas-item__btn canvas-item__btn--danger"
                        onClick={() => { if (window.confirm('¿Eliminar este componente del canvas?')) onRemove(item.instanceId) }} title="Eliminar">×</button>
                    </div>
                  </div>
                )}

                {!fullscreen && !collapsed && previewOpenId === item.instanceId && item.referenceImg && (
                  <div className="canvas-item__preview-panel"
                    onMouseEnter={() => setPreviewOpenId(item.instanceId)}
                    onMouseLeave={() => setPreviewOpenId(null)}>
                    <img src={item.referenceImg} alt="Referencia" draggable={false} />
                  </div>
                )}

                {!fullscreen && (
                  showComment ? (
                    <textarea
                      className={`canvas-item__comment${item.comment ? ' canvas-item__comment--filled' : ''}`}
                      value={item.comment || ''}
                      onChange={e => onUpdateDims(item.instanceId, { comment: e.target.value })}
                      onBlur={e => closeCommentIfEmpty(item.instanceId, e.target.value)}
                      placeholder="Agregar comentario..."
                      rows={1}
                      autoFocus={!item.comment}
                    />
                  ) : (
                    <button className="canvas-item__comment-add" onClick={() => openComment(item.instanceId)}>
                      + comentario
                    </button>
                  )
                )}

                {!fullscreen && (
                  <CanvasItemNotes instanceId={item.instanceId} notes={item.notes} storeId={storeId}
                    onUpdate={notes => onUpdateNotes(item.instanceId, notes)} />
                )}

                {!collapsed && !compact && (
                  <PlaceholderBlock
                    name={item.name} label={item.label} layout={item.layout} cols={item.cols}
                    width={item.width} height={item.height} widthMb={item.widthMb} heightMb={item.heightMb}
                    cardWidth={item.cardWidth} cardHeight={item.cardHeight} bannerSide={item.bannerSide}
                    color={item.color} textVariant={item.textVariant} image={item.exampleImage}
                    isEditing={!fullscreen && editingId === item.instanceId}
                    editValue={editValue} onEditChange={setEditValue}
                    onEditCommit={() => commitEdit(item.instanceId)}
                    onEditCancel={() => setEditingId(null)}
                    onEdit={!fullscreen ? () => startEdit(item) : undefined}
                    onKeyDown={(e) => handleKeyDown(e, item.instanceId)}
                    onDimsCommit={!fullscreen ? (updates) => onUpdateDims(item.instanceId, updates) : undefined}
                    onCardDimsCommit={!fullscreen && item.cardWidth ? (updates) => onUpdateDims(item.instanceId, updates) : undefined}
                  />
                )}

              </div>
            )
          })}
        </div>
      </div>

      {refImgItem && (
        <RefImgModal item={refImgItem.item} field={refImgItem.field} storeId={storeId} onClose={() => setRefImgItem(null)}
          onSave={(img) => onUpdateDims(refImgItem.item.instanceId, { [refImgItem.field]: img })}
          onRemove={() => onUpdateDims(refImgItem.item.instanceId, { [refImgItem.field]: null })} />
      )}

      {exportItem && (
        <ExportComponentModal item={exportItem} currentStoreId={storeId} onClose={() => setExportItem(null)} />
      )}

      {fullscreen && (
        <div className="mini-zoom-ctrl">
          <button
            className="mini-zoom-ctrl__btn"
            onClick={() => onZoomChange(z => Math.max(ZOOM_MIN, +(z - ZOOM_STEP).toFixed(2)))}
            disabled={miniZoom <= ZOOM_MIN}
            title="Achicar componentes"
          >−</button>
          <span className="mini-zoom-ctrl__value">{Math.round(miniZoom * 100)}%</span>
          <button
            className="mini-zoom-ctrl__btn"
            onClick={() => onZoomChange(z => Math.min(ZOOM_MAX, +(z + ZOOM_STEP).toFixed(2)))}
            disabled={miniZoom >= ZOOM_MAX}
            title="Agrandar componentes"
          >+</button>
        </div>
      )}
    </>
  )
}
