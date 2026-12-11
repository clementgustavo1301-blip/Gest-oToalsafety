import React, { createContext, useContext, useState, useEffect, useRef, useCallback } from 'react';
import { sendMessageToAI } from '../services/aiService';
import { useAuth } from './AuthContext';
import {
  parseDocumentForAI,
  buildDocumentsContextText,
  MAX_ATTACHMENT_FILES
} from '../utils/documentParser';
import { sanitizeErrorMessage } from '../utils/errorPolicy';

const AIContext = createContext({});

const INITIAL_WELCOME_MESSAGE = {
  id: 1,
  role: 'assistant',
  text: 'Olá! Sou a EcoIA, sua especialista em Segurança do Trabalho. Você pode me fazer perguntas sobre o sistema ou anexar documentos (PDF, Word, Excel, PowerPoint, TXT ou imagens) para eu ler e analisar.'
};

const MAX_STORED_INTERNAL_TEXT_CHARS = 25000;

const sanitizeMessagesForStorage = (msgs = []) =>
  msgs.map((m) => ({
    id: m.id,
    role: m.role,
    text: m.text,
    ...(Array.isArray(m.attachments) && m.attachments.length > 0 ? { attachments: m.attachments } : {}),
    ...(m.internalText
      ? {
          internalText:
            m.internalText.length > MAX_STORED_INTERNAL_TEXT_CHARS
              ? `${m.internalText.slice(0, MAX_STORED_INTERNAL_TEXT_CHARS)}\n\n[... trecho salvo parcialmente no histórico local ...]`
              : m.internalText
        }
      : {})
  }));

export const useAI = () => useContext(AIContext);

export const AIProvider = ({ children }) => {
  const { activeLink } = useAuth();
  const canBulkInsert =
    String(activeLink?.sector || '').trim().toUpperCase() === 'IPA' &&
    (!activeLink?.status || String(activeLink.status).trim().toLowerCase() === 'approved');

  const [messages, setMessages] = useState(() => {
    try {
      const saved = localStorage.getItem('ecoia_chat_messages');
      const savedTime = localStorage.getItem('ecoia_chat_timestamp');
      if (saved && savedTime) {
        const savedDate = new Date(parseInt(savedTime, 10));
        const today = new Date();
        if (
          savedDate.getDate() === today.getDate() &&
          savedDate.getMonth() === today.getMonth() &&
          savedDate.getFullYear() === today.getFullYear()
        ) {
          const parsed = JSON.parse(saved);
          if (Array.isArray(parsed) && parsed.length > 0) {
            return parsed;
          }
        }
      }
    } catch (e) {
      console.error('Erro ao ler chat salvo:', e);
    }
    return [INITIAL_WELCOME_MESSAGE];
  });

  const [input, setInput] = useState(() => {
    try {
      return localStorage.getItem('ecoia_chat_input') || '';
    } catch {
      return '';
    }
  });

  const [isTyping, setIsTyping] = useState(false);
  const [isExtracting, setIsExtracting] = useState(false);
  const [extractingStatus, setExtractingStatus] = useState('');
  const [attachmentError, setAttachmentError] = useState('');
  const [unreadCount, setUnreadCount] = useState(0);
  const [isActivePage, setIsActivePageState] = useState(false);
  const isActivePageRef = useRef(false);

  const setIsActivePage = useCallback((value) => {
    setIsActivePageState(value);
    isActivePageRef.current = value;
  }, []);

  useEffect(() => {
    try {
      if (messages.length > 0) {
        const storable = sanitizeMessagesForStorage(messages);
        localStorage.setItem('ecoia_chat_messages', JSON.stringify(storable));
        localStorage.setItem('ecoia_chat_timestamp', Date.now().toString());
      }
    } catch (e) {
      // Caso o storage ainda atinja o limite, salva apenas o texto visível das últimas mensagens
      try {
        const compact = messages.slice(-10).map((m) => ({
          id: m.id,
          role: m.role,
          text: m.text,
          ...(Array.isArray(m.attachments) && m.attachments.length > 0 ? { attachments: m.attachments } : {})
        }));
        localStorage.setItem('ecoia_chat_messages', JSON.stringify(compact));
        localStorage.setItem('ecoia_chat_timestamp', Date.now().toString());
      } catch {
        console.error('Erro ao salvar chat:', e);
      }
    }
  }, [messages]);

  useEffect(() => {
    try {
      localStorage.setItem('ecoia_chat_input', input);
    } catch (e) {
      console.error('Erro ao salvar input:', e);
    }
  }, [input]);

  const handleSend = async (userMessageText, attachedFilesInput) => {
    const cleanText = String(userMessageText || '').trim();
    const filesList = Array.isArray(attachedFilesInput)
      ? attachedFilesInput.filter(Boolean)
      : attachedFilesInput
        ? [attachedFilesInput]
        : [];

    if (!cleanText && filesList.length === 0) return false;

    if (filesList.length > MAX_ATTACHMENT_FILES) {
      setAttachmentError(`Envie no máximo ${MAX_ATTACHMENT_FILES} documentos por mensagem.`);
      return false;
    }

    setAttachmentError('');
    setIsExtracting(filesList.length > 0);

    const parsedDocs = [];
    if (filesList.length > 0) {
      try {
        for (let i = 0; i < filesList.length; i++) {
          const file = filesList[i];
          setExtractingStatus(
            filesList.length > 1
              ? `Lendo documento ${i + 1} de ${filesList.length}: ${file.name}...`
              : `Lendo documento: ${file.name}...`
          );
          const parsed = await parseDocumentForAI(file);
          parsedDocs.push(parsed);
        }
      } catch (err) {
        setAttachmentError(err?.message || 'Não foi possível ler o documento anexado.');
        setIsExtracting(false);
        setExtractingStatus('');
        return false;
      }
    }

    const finalMessageText = parsedDocs.length > 0
      ? buildDocumentsContextText(parsedDocs, cleanText)
      : cleanText;

    const geminiParts = [];
    const openAIImages = [];

    parsedDocs.forEach((doc) => {
      if (doc.binaryData?.base64 && doc.binaryData?.mimeType) {
        geminiParts.push({
          inlineData: {
            mimeType: doc.binaryData.mimeType,
            data: doc.binaryData.base64
          }
        });
      }
      if (Array.isArray(doc.previewImages) && doc.previewImages.length > 0) {
        doc.previewImages.forEach((img) => {
          if (img?.dataUrl) {
            openAIImages.push(img.dataUrl);
          }
        });
      }
    });

    const attachmentsMeta = parsedDocs.map((doc) => ({
      name: doc.name,
      size: doc.size,
      kind: doc.kind,
      extension: doc.extension,
      pageCount: doc.pageCount || null,
      sheetCount: doc.sheetCount || null,
      isScannedPdf: Boolean(doc.isScannedPdf)
    }));

    const fallbackVisibleText = parsedDocs.length === 1
      ? `Analise o documento anexado: ${parsedDocs[0].name}`
      : `Analise os ${parsedDocs.length} documentos anexados.`;

    const userMessage = {
      id: Date.now(),
      role: 'user',
      text: cleanText || fallbackVisibleText,
      internalText: finalMessageText,
      attachments: attachmentsMeta,
      geminiParts,
      openAIImages
    };

    let newMessages = [...messages, userMessage];

    if (newMessages.length > 20) {
      newMessages = [newMessages[0], ...newMessages.slice(-19)];
    }

    setMessages(newMessages);
    setInput('');
    try {
      localStorage.removeItem('ecoia_chat_input');
    } catch {
      // ignora erro de storage
    }
    setIsExtracting(false);
    setExtractingStatus('');
    setIsTyping(true);

    try {
      // Envia anexos binários apenas das últimas 3 mensagens com anexo para manter o payload leve e rápido
      const messageIndicesWithBinary = newMessages
        .map((m, idx) => ((m.geminiParts?.length || m.openAIImages?.length) ? idx : -1))
        .filter((idx) => idx >= 0);
      const allowedBinaryIndices = new Set(messageIndicesWithBinary.slice(-3));

      const messagesToSend = newMessages.map((m, idx) => ({
        role: m.role,
        text: m.internalText || m.text,
        geminiParts: allowedBinaryIndices.has(idx) ? (m.geminiParts || []) : [],
        openAIImages: allowedBinaryIndices.has(idx) ? (m.openAIImages || []) : []
      }));

      const userContext = activeLink
        ? {
            sector: activeLink.sector,
            role: activeLink.role,
            status: activeLink.status
          }
        : null;

      const responseText = await sendMessageToAI(messagesToSend, userContext);

      const aiResponse = {
        id: Date.now() + 1,
        role: 'assistant',
        text: responseText
      };

      setMessages((prev) => {
        let updated = [...prev, aiResponse];
        if (updated.length > 20) {
          updated = [updated[0], ...updated.slice(-19)];
        }
        return updated;
      });

      if (!isActivePageRef.current) {
        setUnreadCount((prev) => prev + 1);
      }
    } catch (error) {
      const errorResponse = {
        id: Date.now() + 1,
        role: 'assistant',
        text: `⚠️ **Aviso:** ${sanitizeErrorMessage(error, 'Não foi possível processar sua solicitação no momento.')}`
      };
      setMessages((prev) => {
        let updated = [...prev, errorResponse];
        if (updated.length > 20) {
          updated = [updated[0], ...updated.slice(-19)];
        }
        return updated;
      });
      if (!isActivePageRef.current) setUnreadCount((prev) => prev + 1);
    } finally {
      setIsTyping(false);
    }

    return true;
  };

  const clearChat = useCallback(() => {
    setMessages([INITIAL_WELCOME_MESSAGE]);
    setAttachmentError('');
    try {
      localStorage.removeItem('ecoia_chat_messages');
      localStorage.removeItem('ecoia_chat_timestamp');
    } catch {
      // ignora erro de storage
    }
  }, []);

  const markAsRead = useCallback(() => {
    setUnreadCount(0);
  }, []);

  return (
    <AIContext.Provider
      value={{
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
        activeSector: activeLink?.sector || null,
        unreadCount,
        markAsRead,
        setIsActivePage
      }}
    >
      {children}
    </AIContext.Provider>
  );
};
