import React, { useRef, useEffect, useState } from 'react';
import {
  Send,
  Sparkles,
  Paperclip,
  X,
  FileText,
  FileSpreadsheet,
  Image as ImageIcon,
  Upload,
  AlertCircle,
  RotateCcw,
  Loader2
} from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { useAI } from '../context/AIContext';
import {
  ACCEPTED_DOCUMENT_INPUT,
  MAX_ATTACHMENT_FILES,
  MAX_ATTACHMENT_SIZE_MB,
  formatFileSize
} from '../utils/documentParser';

const getFileIcon = (fileName = '', kind = '') => {
  const lower = String(fileName || '').toLowerCase();
  if (kind === 'image' || /\.(png|jpe?g|webp|gif|bmp)$/.test(lower)) {
    return <ImageIcon size={15} color="var(--primary)" style={{ flexShrink: 0 }} />;
  }
  if (kind === 'spreadsheet' || /\.(xlsx?|ods|csv)$/.test(lower)) {
    return <FileSpreadsheet size={15} color="#16a34a" style={{ flexShrink: 0 }} />;
  }
  return <FileText size={15} color="var(--primary)" style={{ flexShrink: 0 }} />;
};

const AIAssistant = () => {
  const {
    messages,
    input,
    setInput,
    isTyping,
    isExtracting,
    extractingStatus,
    attachmentError,
    setAttachmentError,
    handleSend,
    clearChat,
    canBulkInsert,
    markAsRead,
    setIsActivePage
  } = useAI();

  const [attachedFiles, setAttachedFiles] = useState([]);
  const [isDragging, setIsDragging] = useState(false);
  const dragDepthRef = useRef(0);
  const messagesEndRef = useRef(null);
  const fileInputRef = useRef(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, isTyping, isExtracting]);

  useEffect(() => {
    setIsActivePage(true);
    markAsRead();
    return () => setIsActivePage(false);
  }, [setIsActivePage, markAsRead]);

  const addFilesToQueue = (incomingFileList) => {
    const incoming = Array.from(incomingFileList || []).filter(Boolean);
    if (incoming.length === 0) return;

    setAttachmentError('');
    setAttachedFiles((prev) => {
      const existingKeys = new Set(prev.map((f) => `${f.name}-${f.size}-${f.lastModified}`));
      const merged = [...prev];

      for (const file of incoming) {
        const key = `${file.name}-${file.size}-${file.lastModified}`;
        if (existingKeys.has(key)) continue;
        if (merged.length >= MAX_ATTACHMENT_FILES) {
          setAttachmentError(`Limite de ${MAX_ATTACHMENT_FILES} documentos por mensagem atingido.`);
          break;
        }
        merged.push(file);
        existingKeys.add(key);
      }

      return merged;
    });
  };

  const removeAttachedFile = (indexToRemove) => {
    setAttachedFiles((prev) => prev.filter((_, idx) => idx !== indexToRemove));
    setAttachmentError('');
  };

  const onSubmit = async (e) => {
    e.preventDefault();
    if (isTyping || isExtracting) return;
    const filesToSend = [...attachedFiles];
    const ok = await handleSend(input, filesToSend);
    if (ok) {
      setAttachedFiles([]);
    }
  };

  const handleDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current += 1;
    if (e.dataTransfer?.types && Array.from(e.dataTransfer.types).includes('Files')) {
      setIsDragging(true);
    }
  };

  const handleDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const handleDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) {
      setIsDragging(false);
    }
  };

  const handleDrop = (e) => {
    e.preventDefault();
    e.stopPropagation();
    dragDepthRef.current = 0;
    setIsDragging(false);
    if (isTyping || isExtracting) return;
    if (e.dataTransfer?.files?.length) {
      addFilesToQueue(e.dataTransfer.files);
    }
  };

  const handlePaste = (e) => {
    const items = Array.from(e.clipboardData?.items || []);
    const pastedFiles = items
      .filter((item) => item.kind === 'file')
      .map((item) => item.getAsFile())
      .filter(Boolean);

    if (pastedFiles.length > 0) {
      e.preventDefault();
      addFilesToQueue(pastedFiles);
    }
  };

  const canSend = (Boolean(input.trim()) || attachedFiles.length > 0) && !isTyping && !isExtracting;

  return (
    <div
      onDragEnter={handleDragEnter}
      onDragOver={handleDragOver}
      onDragLeave={handleDragLeave}
      onDrop={handleDrop}
      style={{
        display: 'flex',
        flexDirection: 'column',
        height: '100%',
        backgroundColor: 'var(--background)',
        position: 'relative'
      }}
    >
      {/* Overlay de arrastar e soltar */}
      {isDragging && (
        <div
          style={{
            position: 'absolute',
            inset: '1rem',
            zIndex: 40,
            borderRadius: '1.5rem',
            border: '2px dashed var(--primary)',
            backgroundColor: 'rgba(15, 23, 42, 0.72)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.75rem',
            color: '#ffffff',
            pointerEvents: 'none'
          }}
        >
          <div
            style={{
              width: '56px',
              height: '56px',
              borderRadius: '50%',
              backgroundColor: 'rgba(37, 99, 235, 0.25)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
          >
            <Upload size={26} />
          </div>
          <div style={{ fontSize: '1.125rem', fontWeight: 700 }}>
            Solte seus documentos aqui para a EcoIA ler
          </div>
          <div style={{ fontSize: '0.875rem', opacity: 0.85 }}>
            PDF, Word (.docx), Excel (.xlsx/.csv), PowerPoint (.pptx), TXT ou Imagens (até {MAX_ATTACHMENT_SIZE_MB} MB)
          </div>
        </div>
      )}

      {/* Barra superior discreta (indicador IPA + Nova Conversa) */}
      {(canBulkInsert || messages.length > 1) && (
        <div
          style={{
            position: 'absolute',
            top: '0.85rem',
            right: '1.25rem',
            zIndex: 10,
            display: 'flex',
            alignItems: 'center',
            gap: '0.5rem'
          }}
        >
          {canBulkInsert && (
            <span
              title="No vínculo IPA a EcoIA pode cadastrar múltiplos registros em massa"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.35rem 0.7rem',
                borderRadius: '999px',
                backgroundColor: 'rgba(37, 99, 235, 0.1)',
                border: '1px solid rgba(37, 99, 235, 0.28)',
                color: 'var(--primary)',
                fontSize: '0.75rem',
                fontWeight: 600
              }}
            >
              IPA · Cadastro em massa ativo
            </span>
          )}
          {messages.length > 1 && (
            <button
              type="button"
              onClick={() => {
                clearChat();
                setAttachedFiles([]);
              }}
              disabled={isTyping || isExtracting}
              title="Iniciar nova conversa"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.4rem',
                padding: '0.4rem 0.75rem',
                borderRadius: '999px',
                backgroundColor: 'var(--surface)',
                border: '1px solid var(--border)',
                color: 'var(--text-secondary)',
                fontSize: '0.78rem',
                fontWeight: 500,
                cursor: (isTyping || isExtracting) ? 'not-allowed' : 'pointer',
                boxShadow: 'var(--shadow-sm)',
                transition: 'var(--transition)'
              }}
            >
              <RotateCcw size={13} />
              Nova conversa
            </button>
          )}
        </div>
      )}

      {/* Chat Area */}
      <div style={{
        flex: 1,
        overflowY: 'auto',
        padding: '2.25rem 1rem 11.5rem 1rem',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: '1.75rem'
      }}>
        {messages.length === 1 && (
          <div style={{ textAlign: 'center', marginTop: '8vh', marginBottom: '1.5rem', maxWidth: '640px' }}>
            <div style={{
              width: '64px', height: '64px', borderRadius: '1.5rem', margin: '0 auto 1.5rem auto',
              background: 'linear-gradient(135deg, var(--primary), var(--info))',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', boxShadow: '0 8px 24px rgba(37, 99, 235, 0.25)'
            }}>
              <Sparkles size={32} />
            </div>
            <h1 style={{ fontSize: '2rem', fontWeight: 'bold', color: 'var(--text-primary)', marginBottom: '0.5rem' }}>
              Olá! Como posso ajudar?
            </h1>
            <p style={{ color: 'var(--text-secondary)', fontSize: '1.05rem', marginBottom: '1.25rem' }}>
              Sua Inteligência Artificial especialista em Gestão de SST. Consulte dados do sistema ou anexe documentos para leitura e análise.
            </p>
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.45rem',
                  padding: '0.5rem 0.95rem',
                  borderRadius: '999px',
                  border: '1px solid var(--border)',
                  backgroundColor: 'var(--surface)',
                  color: 'var(--text-primary)',
                  fontSize: '0.85rem',
                  fontWeight: 500,
                  cursor: 'pointer',
                  boxShadow: 'var(--shadow-sm)'
                }}
              >
                <Paperclip size={15} color="var(--primary)" />
                Anexar PDF, Word, Excel, PPTX, TXT ou Imagem
              </button>
            </div>
          </div>
        )}

        {messages.filter((_, i) => !(messages.length === 1 && i === 0)).map((msg) => (
          <div key={msg.id} style={{
            width: '100%',
            maxWidth: '980px',
            display: 'flex',
            gap: '1.25rem',
            justifyContent: msg.role === 'user' ? 'flex-end' : 'flex-start',
            alignItems: 'flex-start'
          }}>
            {msg.role === 'assistant' && (
              <div style={{
                width: '36px', height: '36px', borderRadius: '50%',
                background: 'linear-gradient(135deg, var(--primary), var(--info))',
                display: 'flex', alignItems: 'center', justifyContent: 'center',
                color: 'white', flexShrink: 0, marginTop: '0.25rem',
                boxShadow: '0 2px 8px rgba(37, 99, 235, 0.2)'
              }}>
                <Sparkles size={18} />
              </div>
            )}

            <div style={{
              maxWidth: msg.role === 'user' ? '72%' : '100%',
              minWidth: 0,
              flex: msg.role === 'assistant' ? 1 : 'initial',
              backgroundColor: msg.role === 'user' ? 'var(--surface)' : 'transparent',
              color: 'var(--text-primary)',
              border: msg.role === 'user' ? '1px solid var(--border)' : 'none',
              borderRadius: msg.role === 'user' ? '1.5rem' : '0',
              padding: msg.role === 'user' ? '0.875rem 1.25rem' : '0.25rem 0',
              fontSize: '1rem',
              lineHeight: 1.6,
              boxShadow: msg.role === 'user' ? 'var(--shadow-sm)' : 'none',
              overflowX: msg.role === 'assistant' ? 'auto' : 'visible'
            }}>
              {msg.role === 'user' && Array.isArray(msg.attachments) && msg.attachments.length > 0 && (
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.4rem', marginBottom: '0.55rem' }}>
                  {msg.attachments.map((att, idx) => (
                    <span
                      key={`${att.name}-${idx}`}
                      style={{
                        display: 'inline-flex',
                        alignItems: 'center',
                        gap: '0.35rem',
                        padding: '0.25rem 0.6rem',
                        borderRadius: '0.65rem',
                        backgroundColor: 'var(--background)',
                        border: '1px solid var(--border)',
                        fontSize: '0.78rem',
                        color: 'var(--text-primary)',
                        maxWidth: '100%'
                      }}
                    >
                      {getFileIcon(att.name, att.kind)}
                      <span style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: '220px' }}>
                        {att.name}
                      </span>
                      <span style={{ color: 'var(--text-secondary)', fontSize: '0.72rem', whiteSpace: 'nowrap' }}>
                        {formatFileSize(att.size)}
                        {att.pageCount ? ` · ${att.pageCount} pág.` : ''}
                        {att.sheetCount ? ` · ${att.sheetCount} aba(s)` : ''}
                      </span>
                    </span>
                  ))}
                </div>
              )}

              {msg.role === 'assistant' ? (
                <div className="markdown-content">
                  <ReactMarkdown remarkPlugins={[remarkGfm]}>{msg.text}</ReactMarkdown>
                </div>
              ) : (
                <div style={{ whiteSpace: 'pre-wrap' }}>{msg.text}</div>
              )}
            </div>
          </div>
        ))}

        {(isExtracting || isTyping) && (
          <div style={{ width: '100%', maxWidth: '980px', display: 'flex', gap: '1.25rem', alignItems: 'center' }}>
            <div style={{
              width: '36px', height: '36px', borderRadius: '50%',
              background: 'linear-gradient(135deg, var(--primary), var(--info))',
              display: 'flex', alignItems: 'center', justifyContent: 'center',
              color: 'white', flexShrink: 0,
              boxShadow: '0 2px 8px rgba(37, 99, 235, 0.2)'
            }}>
              {isExtracting ? <Loader2 size={18} className="spin-icon" /> : <Sparkles size={18} />}
            </div>
            {isExtracting ? (
              <div style={{ color: 'var(--text-secondary)', fontSize: '0.9rem', fontWeight: 500 }}>
                {extractingStatus || 'Lendo documento anexado...'}
              </div>
            ) : (
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.375rem', color: 'var(--text-secondary)' }}>
                <span className="typing-dot" style={{ animationDelay: '0s' }}>•</span>
                <span className="typing-dot" style={{ animationDelay: '0.2s' }}>•</span>
                <span className="typing-dot" style={{ animationDelay: '0.4s' }}>•</span>
              </div>
            )}
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Floating Input Area */}
      <div style={{
        position: 'absolute',
        bottom: 0, left: 0, width: '100%',
        padding: '0 1rem 1.25rem 1rem',
        background: 'linear-gradient(to top, var(--background) 76%, transparent)'
      }}>
        <div style={{ maxWidth: '980px', margin: '0 auto' }}>
          {/* Mensagem de erro de anexo */}
          {attachmentError && (
            <div
              role="alert"
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                gap: '0.75rem',
                padding: '0.55rem 0.9rem',
                marginBottom: '0.65rem',
                borderRadius: '0.85rem',
                backgroundColor: 'rgba(239, 68, 68, 0.1)',
                border: '1px solid rgba(239, 68, 68, 0.35)',
                color: '#dc2626',
                fontSize: '0.84rem'
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <AlertCircle size={16} style={{ flexShrink: 0 }} />
                <span>{attachmentError}</span>
              </div>
              <button
                type="button"
                onClick={() => setAttachmentError('')}
                style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', display: 'flex' }}
                aria-label="Fechar aviso"
              >
                <X size={15} />
              </button>
            </div>
          )}

          {/* Preview dos Anexos na fila */}
          {attachedFiles.length > 0 && (
            <div style={{
              display: 'flex',
              flexWrap: 'wrap',
              gap: '0.5rem',
              marginBottom: '0.65rem'
            }}>
              {attachedFiles.map((file, idx) => (
                <div
                  key={`${file.name}-${file.size}-${idx}`}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '0.5rem',
                    padding: '0.45rem 0.75rem',
                    backgroundColor: 'var(--surface)',
                    borderRadius: '0.9rem',
                    border: '1px solid var(--border)',
                    color: 'var(--text-primary)',
                    boxShadow: 'var(--shadow-sm)',
                    maxWidth: '100%'
                  }}
                >
                  {getFileIcon(file.name)}
                  <span style={{
                    fontSize: '0.8125rem',
                    fontWeight: 500,
                    maxWidth: '220px',
                    overflow: 'hidden',
                    textOverflow: 'ellipsis',
                    whiteSpace: 'nowrap'
                  }}>
                    {file.name}
                  </span>
                  <span style={{ fontSize: '0.73rem', color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                    {formatFileSize(file.size)}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeAttachedFile(idx)}
                    disabled={isExtracting}
                    title="Remover anexo"
                    style={{
                      background: 'none',
                      border: 'none',
                      color: 'var(--text-secondary)',
                      cursor: isExtracting ? 'not-allowed' : 'pointer',
                      display: 'flex',
                      padding: 0
                    }}
                  >
                    <X size={15} />
                  </button>
                </div>
              ))}
            </div>
          )}

          <form
            onSubmit={onSubmit}
            style={{
              display: 'flex',
              gap: '0.5rem',
              backgroundColor: 'var(--surface)',
              padding: '0.5rem 0.5rem 0.5rem 0.75rem',
              borderRadius: '2rem',
              border: '1px solid var(--border)',
              boxShadow: '0 4px 16px rgba(0, 0, 0, 0.05)',
              alignItems: 'center',
              transition: 'var(--transition)'
            }}
          >
            <input
              type="file"
              accept={ACCEPTED_DOCUMENT_INPUT}
              multiple
              ref={fileInputRef}
              style={{ display: 'none' }}
              onChange={(e) => {
                if (e.target.files?.length) {
                  addFilesToQueue(e.target.files);
                }
                e.target.value = '';
              }}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={isTyping || isExtracting}
              style={{
                height: '36px',
                padding: '0 0.75rem',
                borderRadius: '999px',
                backgroundColor: 'var(--background)',
                color: attachedFiles.length > 0 ? 'var(--primary)' : 'var(--text-secondary)',
                border: `1px solid ${attachedFiles.length > 0 ? 'var(--primary)' : 'var(--border)'}`,
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
                gap: '0.35rem',
                fontSize: '0.8rem',
                fontWeight: 500,
                flexShrink: 0,
                cursor: (isTyping || isExtracting) ? 'not-allowed' : 'pointer',
                transition: 'var(--transition)'
              }}
              onMouseEnter={(e) => {
                if (!isTyping && !isExtracting) {
                  e.currentTarget.style.color = 'var(--primary)';
                  e.currentTarget.style.borderColor = 'var(--primary)';
                }
              }}
              onMouseLeave={(e) => {
                if (attachedFiles.length === 0) {
                  e.currentTarget.style.color = 'var(--text-secondary)';
                  e.currentTarget.style.borderColor = 'var(--border)';
                }
              }}
              title="Anexar documento (PDF, Word, Excel, PowerPoint, TXT ou Imagem)"
            >
              <Paperclip size={15} />
              <span>Anexar</span>
            </button>

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onPaste={handlePaste}
              placeholder={
                isExtracting
                  ? (extractingStatus || 'Lendo documento anexado, aguarde...')
                  : attachedFiles.length > 0
                    ? 'Pergunte algo sobre o(s) documento(s) anexado(s) ou envie direto...'
                    : 'Escreva sua mensagem, cole uma imagem ou anexe um documento...'
              }
              disabled={isExtracting}
              style={{
                flex: 1,
                border: 'none',
                outline: 'none',
                backgroundColor: 'transparent',
                padding: '0.5rem',
                fontSize: '1rem',
                color: 'var(--text-primary)',
                minWidth: 0
              }}
            />

            <button
              type="submit"
              disabled={!canSend}
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '50%',
                backgroundColor: canSend ? 'var(--text-primary)' : 'var(--background)',
                color: canSend ? 'var(--surface)' : 'var(--text-secondary)',
                border: 'none',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
                cursor: canSend ? 'pointer' : 'not-allowed',
                transition: 'var(--transition)'
              }}
              title="Enviar"
            >
              <Send size={18} style={{ marginLeft: canSend ? '2px' : '0' }} />
            </button>
          </form>

          <div style={{ textAlign: 'center', marginTop: '0.6rem', fontSize: '0.75rem', color: 'var(--text-secondary)' }}>
            Aceita PDF (inclusive digitalizado), Word (.docx), Excel (.xlsx/.xls/.csv), PowerPoint (.pptx), TXT e Imagens · arraste, clique em Anexar ou cole com Ctrl+V.
          </div>
        </div>
      </div>

      <style>{`
        .typing-dot {
          font-size: 1.5rem;
          line-height: 0.5;
          color: var(--text-secondary);
          animation: typing 1.4s infinite ease-in-out both;
        }
        .spin-icon {
          animation: ecoia-spin 1s linear infinite;
        }
        @keyframes ecoia-spin {
          from { transform: rotate(0deg); }
          to { transform: rotate(360deg); }
        }
        @keyframes typing {
          0%, 80%, 100% { opacity: 0.3; transform: scale(0.8); }
          40% { opacity: 1; transform: scale(1.2); }
        }
        .markdown-content p { margin-top: 0; margin-bottom: 0.75rem; }
        .markdown-content p:last-child { margin-bottom: 0; }
        .markdown-content ul, .markdown-content ol { margin-top: 0; margin-bottom: 0.75rem; padding-left: 1.5rem; }
        .markdown-content li { margin-bottom: 0.25rem; }
        .markdown-content strong { font-weight: 700; color: inherit; }
        .markdown-content h1, .markdown-content h2, .markdown-content h3 { margin-top: 1rem; margin-bottom: 0.5rem; font-weight: 700; }
        .markdown-content table { display: block; overflow-x: auto; border-collapse: collapse; width: 100%; margin-bottom: 0.9rem; font-size: 0.8125rem; border-radius: 0.5rem; }
        .markdown-content th, .markdown-content td { border: 1px solid var(--border); padding: 0.45rem 0.65rem; text-align: left; vertical-align: top; }
        .markdown-content th { background-color: var(--surface); font-weight: 700; white-space: nowrap; position: static; }
        .markdown-content tbody tr:nth-child(even) { background-color: rgba(148, 163, 184, 0.06); }
      `}</style>
    </div>
  );
};

export default AIAssistant;
