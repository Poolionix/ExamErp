import { useEffect, useMemo, useState } from 'react';
import { parseDocxArrayBuffer, parsePptxArrayBuffer } from '../utils/officePreview';

function parseStructuredBlocks(rawText = '') {
  const lines = String(rawText || '')
    .replace(/\r\n/g, '\n')
    .split('\n');

  const blocks = [];
  let currentBullets = [];

  const flushBullets = () => {
    if (currentBullets.length > 0) {
      blocks.push({ kind: 'bullets', items: currentBullets });
      currentBullets = [];
    }
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushBullets();
      continue;
    }

    if (/^(?:[-*•▪◦]|\d+[.)])\s+/.test(line)) {
      const cleaned = line.replace(/^(?:[-*•▪◦]|\d+[.)])\s+/, '').trim();
      if (cleaned) {
        currentBullets.push(cleaned);
      }
      continue;
    }

    flushBullets();

    const looksLikeHeading =
      line.length <= 72 &&
      !/[.!?,;]$/.test(line) &&
      (blocks.length === 0 || /^[A-Z0-9]/.test(line));

    if (looksLikeHeading && blocks.length > 0) {
      blocks.push({ kind: 'subheading', text: line });
    } else {
      blocks.push({ kind: 'paragraph', text: line });
    }
  }

  flushBullets();
  return blocks;
}

export default function MaterialPreviewModal({
  isOpen,
  title,
  subtitle,
  courseCode,
  fileType,
  fileUrl,
  loading,
  error,
  blobUrl,
  contentType,
  textContent,
  extractedText,
  onClose,
}) {
  const normalizedType = String(contentType || '').toLowerCase();
  const ext = String(fileType || title?.split('.').pop() || '').toLowerCase();
  const isImage = normalizedType.startsWith('image/') || ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(ext);
  const isText = normalizedType.startsWith('text/');
  const isPptx = ext === 'pptx' || normalizedType.includes('presentationml');
  const isDocx = ext === 'docx' || normalizedType.includes('wordprocessingml');
  const isPdf = normalizedType.includes('pdf') || (!isText && !isImage && !isPptx && !isDocx && ext === 'pdf');

  const [officeState, setOfficeState] = useState({
    url: '',
    slides: [],
    docxText: '',
    error: '',
  });

  useEffect(() => {
    if (!isOpen || !blobUrl || (!isPptx && !isDocx)) {
      return undefined;
    }

    let cancelled = false;
    let createdUrls = [];

    const loadOfficePreview = async () => {
      try {
        const res = await fetch(blobUrl);
        const arrayBuffer = await res.arrayBuffer();
        if (cancelled) return;

        if (isPptx) {
          const parsed = await parsePptxArrayBuffer(arrayBuffer);
          if (cancelled) {
            parsed.objectUrls.forEach((u) => URL.revokeObjectURL(u));
            return;
          }
          createdUrls = parsed.objectUrls;
          setOfficeState({
            url: blobUrl,
            slides: parsed.slides,
            docxText: '',
            error: '',
          });
        } else if (isDocx) {
          const docxText = await parseDocxArrayBuffer(arrayBuffer);
          if (cancelled) return;
          setOfficeState({
            url: blobUrl,
            slides: [],
            docxText,
            error: '',
          });
        }
      } catch (err) {
        if (cancelled) return;
        setOfficeState({
          url: blobUrl,
          slides: [],
          docxText: '',
          error: err?.message || 'Unable to parse document preview.',
        });
      }
    };

    loadOfficePreview();

    return () => {
      cancelled = true;
      createdUrls.forEach((u) => URL.revokeObjectURL(u));
    };
  }, [isOpen, blobUrl, isPptx, isDocx]);

  const cleanTitle = useMemo(() => {
    return String(title || 'Study Material').replace(/\.[^/.]+$/, '').trim() || 'Study Material';
  }, [title]);

  const isOfficeLoading = (isPptx || isDocx) && Boolean(blobUrl) && officeState.url !== blobUrl;
  const activeSlides = isPptx && officeState.url === blobUrl ? officeState.slides : [];
  const activeDocxText = isDocx && officeState.url === blobUrl ? officeState.docxText : '';
  const activeOfficeError = (isPptx || isDocx) && officeState.url === blobUrl ? officeState.error : '';

  const effectiveText = isText
    ? textContent
    : isDocx
      ? activeDocxText || extractedText || ''
      : !isImage && !isPdf && !isPptx && extractedText
        ? extractedText
        : '';

  const showStructuredText = isText || (isDocx && Boolean(effectiveText)) || (!isImage && !isPdf && !isPptx && Boolean(effectiveText));

  const blocks = useMemo(() => {
    return showStructuredText ? parseStructuredBlocks(effectiveText) : [];
  }, [showStructuredText, effectiveText]);

  if (!isOpen) return null;

  const badgeCourse = String(courseCode || 'STUDY').trim().toUpperCase();
  const headerKicker = `${badgeCourse && badgeCourse !== 'FILE' ? badgeCourse : 'STUDY'} • ${isPptx ? 'PRESENTATION SLIDES' : 'STUDY NOTES'}`;

  return (
    <div
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.5)',
        backdropFilter: 'blur(3px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 1400,
        padding: '18px',
      }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(940px, 95vw)',
          height: 'min(88vh, 800px)',
          backgroundColor: '#ffffff',
          color: '#1e293b',
          borderRadius: '18px',
          border: '1px solid #e2e8f0',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          boxShadow: '0 24px 60px rgba(15, 23, 42, 0.25)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            padding: '14px 20px',
            backgroundColor: '#ffffff',
            borderBottom: '1px solid #e2e8f0',
          }}
        >
          <div style={{ minWidth: 0 }}>
            <strong
              style={{
                display: 'block',
                color: '#0f172a',
                fontSize: '0.96rem',
                overflow: 'hidden',
                textOverflow: 'ellipsis',
                whiteSpace: 'nowrap',
              }}
            >
              {title || cleanTitle}
            </strong>
            {subtitle && (
              <span style={{ fontSize: '0.78rem', color: '#64748b' }}>
                {subtitle}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center', flexShrink: 0 }}>
            <a
              href={blobUrl || fileUrl}
              target="_blank"
              rel="noopener noreferrer"
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid rgba(79, 61, 245, 0.3)',
                backgroundColor: 'rgba(79, 61, 245, 0.08)',
                color: '#4f3df5',
                fontSize: '0.78rem',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              Open in new tab
            </a>
            <button
              type="button"
              onClick={onClose}
              style={{
                padding: '6px 12px',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                backgroundColor: '#ffffff',
                color: '#1e293b',
                fontSize: '0.78rem',
                fontWeight: 600,
                cursor: 'pointer',
              }}
            >
              Close
            </button>
          </div>
        </div>

        <div
          style={{
            flex: 1,
            minHeight: 0,
            backgroundColor: '#f8fafc',
            color: '#1e293b',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            padding: '24px',
            overflow: 'auto',
          }}
        >
          {loading || isOfficeLoading ? (
            <p style={{ margin: 'auto', color: '#475569', fontWeight: 600 }}>
              Loading material preview...
            </p>
          ) : error ? (
            <div style={{ margin: 'auto', textAlign: 'center', padding: '2rem', maxWidth: '460px' }}>
              <p style={{ margin: '0 0 1rem', color: '#dc2626', fontWeight: 600 }}>
                {error}
              </p>
              <a
                href={fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={{
                  padding: '8px 14px',
                  borderRadius: '8px',
                  border: '1px solid rgba(79, 61, 245, 0.3)',
                  backgroundColor: 'rgba(79, 61, 245, 0.08)',
                  color: '#4f3df5',
                  fontSize: '0.82rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Try opening directly
              </a>
            </div>
          ) : isImage ? (
            <div
              style={{
                width: '100%',
                maxWidth: '820px',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '20px',
                boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
                display: 'flex',
                justifyContent: 'center',
              }}
            >
              <img
                src={blobUrl}
                alt={cleanTitle}
                style={{ maxWidth: '100%', maxHeight: '64vh', objectFit: 'contain', borderRadius: '8px' }}
              />
            </div>
          ) : isPptx && activeSlides.length > 0 && !activeOfficeError ? (
            <div
              style={{
                width: '100%',
                maxWidth: '820px',
                display: 'flex',
                flexDirection: 'column',
                gap: '18px',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  gap: '12px',
                  padding: '12px 18px',
                  backgroundColor: '#ffffff',
                  border: '1px solid #e2e8f0',
                  borderRadius: '14px',
                }}
              >
                <span
                  style={{
                    color: '#4f46e5',
                    fontSize: '0.74rem',
                    fontWeight: 800,
                    letterSpacing: '0.08em',
                  }}
                >
                  {headerKicker}
                </span>
                <span
                  style={{
                    padding: '4px 10px',
                    borderRadius: '999px',
                    backgroundColor: 'rgba(79, 70, 229, 0.1)',
                    color: '#4f46e5',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                  }}
                >
                  {activeSlides.length} {activeSlides.length === 1 ? 'slide' : 'slides'}
                </span>
              </div>

              {activeSlides.map((slide) => (
                <div
                  key={slide.slideNumber}
                  style={{
                    backgroundColor: '#ffffff',
                    border: '1px solid #e2e8f0',
                    borderRadius: '16px',
                    padding: '24px 28px',
                    boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '12px',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '10px' }}>
                    <span
                      style={{
                        padding: '3px 10px',
                        borderRadius: '999px',
                        backgroundColor: '#f1f5f9',
                        color: '#475569',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                      }}
                    >
                      Slide {slide.slideNumber} / {activeSlides.length}
                    </span>
                  </div>

                  {slide.title && (
                    <h3
                      style={{
                        margin: 0,
                        fontSize: '1.2rem',
                        fontWeight: 800,
                        color: '#0f172a',
                        letterSpacing: '-0.015em',
                      }}
                    >
                      {slide.title}
                    </h3>
                  )}

                  {slide.items.length > 0 && (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                      {slide.items.map((entry, entryIdx) => {
                        if (entry.kind === 'subtitle') {
                          return (
                            <p
                              key={entryIdx}
                              style={{
                                margin: 0,
                                fontSize: '0.96rem',
                                fontWeight: 600,
                                color: '#475569',
                              }}
                            >
                              {entry.text}
                            </p>
                          );
                        }
                        if (entry.kind === 'bullet') {
                          return (
                            <div
                              key={entryIdx}
                              style={{
                                position: 'relative',
                                paddingLeft: '16px',
                                fontSize: '0.92rem',
                                lineHeight: 1.6,
                                color: '#334155',
                              }}
                            >
                              <span
                                style={{
                                  position: 'absolute',
                                  left: 0,
                                  top: '9px',
                                  width: '6px',
                                  height: '6px',
                                  borderRadius: '50%',
                                  backgroundColor: '#6366f1',
                                }}
                              />
                              {entry.text}
                            </div>
                          );
                        }
                        return (
                          <p
                            key={entryIdx}
                            style={{
                              margin: 0,
                              fontSize: '0.92rem',
                              lineHeight: 1.65,
                              color: '#334155',
                            }}
                          >
                            {entry.text}
                          </p>
                        );
                      })}
                    </div>
                  )}

                  {slide.tables.map((rows, tblIdx) => (
                    <div key={tblIdx} style={{ overflowX: 'auto', marginTop: '4px' }}>
                      <table
                        style={{
                          width: '100%',
                          borderCollapse: 'collapse',
                          fontSize: '0.84rem',
                        }}
                      >
                        <tbody>
                          {rows.map((row, rIdx) => (
                            <tr
                              key={rIdx}
                              style={{
                                backgroundColor: rIdx === 0 ? '#f8fafc' : '#ffffff',
                              }}
                            >
                              {row.map((cell, cIdx) => (
                                <td
                                  key={cIdx}
                                  style={{
                                    border: '1px solid #e2e8f0',
                                    padding: '8px 10px',
                                    fontWeight: rIdx === 0 ? 700 : 400,
                                    color: rIdx === 0 ? '#0f172a' : '#334155',
                                  }}
                                >
                                  {cell}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  ))}

                  {slide.images.length > 0 && (
                    <div
                      style={{
                        display: 'grid',
                        gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))',
                        gap: '12px',
                        marginTop: '4px',
                      }}
                    >
                      {slide.images.map((img, imgIdx) => (
                        <div
                          key={imgIdx}
                          style={{
                            border: '1px solid #e2e8f0',
                            borderRadius: '10px',
                            padding: '8px',
                            backgroundColor: '#f8fafc',
                            display: 'flex',
                            justifyContent: 'center',
                          }}
                        >
                          <img
                            src={img.url}
                            alt={img.name}
                            style={{ maxWidth: '100%', maxHeight: '280px', objectFit: 'contain', borderRadius: '6px' }}
                          />
                        </div>
                      ))}
                    </div>
                  )}

                  {slide.notes && (
                    <div
                      style={{
                        marginTop: '4px',
                        padding: '10px 12px',
                        borderRadius: '10px',
                        backgroundColor: '#f8fafc',
                        border: '1px solid #e2e8f0',
                        fontSize: '0.8rem',
                        color: '#475569',
                        lineHeight: 1.5,
                      }}
                    >
                      <strong style={{ color: '#334155' }}>Speaker notes: </strong>
                      {slide.notes}
                    </div>
                  )}
                </div>
              ))}
            </div>
          ) : showStructuredText ? (
            <div
              style={{
                width: '100%',
                maxWidth: '780px',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '28px 34px',
                boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
                color: '#1e293b',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  paddingBottom: '14px',
                  marginBottom: '20px',
                  borderBottom: '1px solid #e2e8f0',
                  color: '#4f46e5',
                  fontSize: '0.74rem',
                  fontWeight: 800,
                  letterSpacing: '0.08em',
                }}
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                  <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                  <polyline points="14 2 14 8 20 8" />
                </svg>
                <span>{headerKicker}</span>
              </div>

              <h2
                style={{
                  margin: '0 0 14px',
                  fontSize: '1.45rem',
                  fontWeight: 800,
                  color: '#0f172a',
                  letterSpacing: '-0.02em',
                }}
              >
                {cleanTitle}
              </h2>

              {blocks.length === 0 ? (
                <p style={{ margin: 0, color: '#64748b', fontSize: '0.92rem' }}>
                  No readable text content found for this file.
                </p>
              ) : (
                blocks.map((block, idx) => {
                  if (block.kind === 'subheading') {
                    return (
                      <h3
                        key={idx}
                        style={{
                          margin: '20px 0 10px',
                          fontSize: '1rem',
                          fontWeight: 700,
                          color: '#0f172a',
                        }}
                      >
                        {block.text}
                      </h3>
                    );
                  }
                  if (block.kind === 'bullets') {
                    return (
                      <ul
                        key={idx}
                        style={{
                          margin: '8px 0 14px',
                          paddingLeft: '18px',
                          listStyle: 'none',
                          display: 'flex',
                          flexDirection: 'column',
                          gap: '8px',
                        }}
                      >
                        {block.items.map((bullet, bIdx) => (
                          <li
                            key={bIdx}
                            style={{
                              position: 'relative',
                              paddingLeft: '14px',
                              fontSize: '0.92rem',
                              lineHeight: 1.65,
                              color: '#334155',
                            }}
                          >
                            <span
                              style={{
                                position: 'absolute',
                                left: 0,
                                top: '9px',
                                width: '5px',
                                height: '5px',
                                borderRadius: '50%',
                                backgroundColor: '#6366f1',
                              }}
                            />
                            {bullet}
                          </li>
                        ))}
                      </ul>
                    );
                  }
                  return (
                    <p
                      key={idx}
                      style={{
                        margin: '0 0 12px',
                        fontSize: '0.94rem',
                        lineHeight: 1.7,
                        color: '#334155',
                      }}
                    >
                      {block.text}
                    </p>
                  );
                })
              )}
            </div>
          ) : isPdf ? (
            <iframe
              title={cleanTitle}
              src={blobUrl}
              style={{
                width: '100%',
                height: '100%',
                border: '1px solid #e2e8f0',
                borderRadius: '12px',
                backgroundColor: '#ffffff',
                colorScheme: 'light',
              }}
            />
          ) : (
            <div
              style={{
                margin: 'auto',
                width: '100%',
                maxWidth: '480px',
                backgroundColor: '#ffffff',
                border: '1px solid #e2e8f0',
                borderRadius: '16px',
                padding: '28px',
                textAlign: 'center',
                boxShadow: '0 4px 20px rgba(15, 23, 42, 0.04)',
              }}
            >
              <p style={{ margin: '0 0 1rem', color: '#1e293b', fontWeight: 600 }}>
                Inline browser preview is not supported for .{ext || 'this'} files.
              </p>
              <a
                href={blobUrl || fileUrl}
                target="_blank"
                rel="noopener noreferrer"
                download={title}
                style={{
                  display: 'inline-block',
                  padding: '9px 18px',
                  borderRadius: '10px',
                  backgroundColor: '#4f3df5',
                  color: '#ffffff',
                  fontSize: '0.85rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                }}
              >
                Download / Open File
              </a>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
