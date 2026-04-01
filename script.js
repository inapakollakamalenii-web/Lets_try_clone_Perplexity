// Antara — Frontend Controller
// Handles chat interaction, PDF uploads, and UI behavior

document.addEventListener('DOMContentLoaded', () => {
    // ─── DOM References ───────────────────────────────────
    const sidebar = document.getElementById('sidebar');
    const menuToggle = document.getElementById('menu-toggle');
    const chatInput = document.getElementById('chat-input');
    const sendBtn = document.getElementById('send-btn');
    const chatHistory = document.getElementById('chat-history');
    const greetSection = document.getElementById('greet-section');
    const suggestionsGrid = document.getElementById('suggestions-grid');
    const modelSelect = document.getElementById('model-select');
    const memoryCount = document.getElementById('memory-count');

    // PDF elements
    const pdfUpload = document.getElementById('pdf-upload');
    const uploadPdfIcon = document.getElementById('upload-pdf-icon');
    const pdfStatus = document.getElementById('pdf-status');
    const clearPdfBtn = document.getElementById('clear-pdf');
    const newChatBtn = document.getElementById('new-chat-btn');

    const BACKEND_URL = "";  // Same origin — Flask serves everything
    let messageCounter = 0;

    // ─── Sidebar Toggle ───────────────────────────────────
    menuToggle.addEventListener('click', () => {
        sidebar.classList.toggle('collapsed');
    });

    // Auto-collapse on small screens
    if (window.innerWidth < 1024) {
        sidebar.classList.add('collapsed');
    }

    // ─── New Chat ─────────────────────────────────────────
    newChatBtn.addEventListener('click', async () => {
        try {
            await fetch(`${BACKEND_URL}/clear`, { method: 'POST' });
            window.location.reload();
        } catch (e) {
            console.error("Failed to clear context:", e);
        }
    });

    // ─── Textarea Auto-Resize ─────────────────────────────
    chatInput.addEventListener('input', () => {
        chatInput.style.height = 'auto';
        chatInput.style.height = Math.min(chatInput.scrollHeight, 160) + 'px';
        
        // Toggle send button active state
        if (chatInput.value.trim()) {
            sendBtn.classList.add('active');
        } else {
            sendBtn.classList.remove('active');
        }
    });

    // ─── Suggestion Card Clicks ───────────────────────────
    document.querySelectorAll('.suggestion-card').forEach(card => {
        card.addEventListener('click', () => {
            const prompt = card.dataset.prompt;
            if (prompt) {
                chatInput.value = prompt;
                chatInput.dispatchEvent(new Event('input'));
                handleSendMessage();
            }
        });
    });

    // ─── PDF Upload ───────────────────────────────────────
    uploadPdfIcon.addEventListener('click', () => {
        pdfUpload.click();
    });

    pdfUpload.addEventListener('change', async (e) => {
        const file = e.target.files[0];
        if (!file) return;

        const formData = new FormData();
        formData.append('file', file);

        showChatArea();
        const loadingId = appendMessage('ai', `Uploading "${file.name}"...`, true);

        try {
            const response = await fetch(`${BACKEND_URL}/upload`, {
                method: 'POST',
                body: formData
            });
            const result = await response.json();

            if (result.success) {
                pdfStatus.style.display = 'flex';
                updateMessage(loadingId, `📄 **${result.filename || file.name}** loaded successfully\n\n${result.page_count} pages · ${result.char_count.toLocaleString()} characters\n\nYou can now ask questions about this document.`);
            } else {
                updateMessage(loadingId, `Upload failed: ${result.error}`);
            }
        } catch (err) {
            console.error("Upload Error:", err);
            updateMessage(loadingId, "Could not connect to backend. Make sure app.py is running.");
        }
    });

    clearPdfBtn.addEventListener('click', async () => {
        await fetch(`${BACKEND_URL}/clear`, { method: 'POST' });
        pdfStatus.style.display = 'none';
        pdfUpload.value = '';
    });

    // ─── Chat Input Handlers ──────────────────────────────
    chatInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            if (chatInput.value.trim()) {
                handleSendMessage();
            }
        }
    });

    sendBtn.addEventListener('click', () => {
        if (chatInput.value.trim()) {
            handleSendMessage();
        }
    });

    // ─── Core Chat Logic ──────────────────────────────────
    async function handleSendMessage() {
        const text = chatInput.value.trim();
        if (!text) return;

        showChatArea();
        appendMessage('user', text);
        chatInput.value = '';
        chatInput.style.height = 'auto';
        sendBtn.classList.remove('active');

        const loadingMsgId = appendMessage('ai', 'Thinking...', true);

        try {
            const response = await fetch(`${BACKEND_URL}/chat`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ message: text })
            });
            const result = await response.json();

            if (result.response) {
                updateMessage(loadingMsgId, result.response);
                // Update memory counter
                messageCounter++;
                memoryCount.textContent = messageCounter;
            } else {
                updateMessage(loadingMsgId, "Error: " + (result.error || "No response received."));
            }
        } catch (error) {
            console.error('Backend error:', error);
            updateMessage(loadingMsgId, "Could not reach the backend. Ensure app.py is running on port 5000.");
        }
    }

    // ─── UI Helpers ───────────────────────────────────────
    function showChatArea() {
        if (greetSection.style.display !== 'none') {
            greetSection.style.display = 'none';
            suggestionsGrid.style.display = 'none';
            chatHistory.style.display = 'flex';
        }
    }

    function appendMessage(sender, text, isLoading = false) {
        const messageId = 'msg-' + Date.now() + '-' + Math.random().toString(36).slice(2, 6);
        const msgDiv = document.createElement('div');
        msgDiv.id = messageId;
        msgDiv.className = `message ${sender}-message`;

        if (sender === 'ai') {
            const icon = document.createElement('div');
            icon.className = 'ai-icon';
            icon.innerHTML = '<span class="material-symbols-rounded">auto_awesome</span>';
            msgDiv.appendChild(icon);
        }

        const content = document.createElement('div');
        content.className = 'message-content';

        if (isLoading) {
            content.textContent = text;
            content.classList.add('loading-text');
        } else {
            content.innerHTML = formatMessage(text);
        }

        msgDiv.appendChild(content);
        chatHistory.appendChild(msgDiv);
        chatHistory.scrollTop = chatHistory.scrollHeight;

        return messageId;
    }

    function updateMessage(messageId, newText) {
        const msgDiv = document.getElementById(messageId);
        if (msgDiv) {
            const content = msgDiv.querySelector('.message-content');
            content.innerHTML = formatMessage(newText);
            content.classList.remove('loading-text');
            chatHistory.scrollTop = chatHistory.scrollHeight;
        }
    }

    function formatMessage(text) {
        // Simple markdown-like formatting
        let html = escapeHtml(text);

        // Bold: **text**
        html = html.replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>');

        // Italic: *text*
        html = html.replace(/(?<!\*)\*(?!\*)(.*?)(?<!\*)\*(?!\*)/g, '<em>$1</em>');

        // Inline code: `code`
        html = html.replace(/`([^`]+)`/g, '<code style="background:rgba(255,255,255,0.08);padding:2px 6px;border-radius:4px;font-family:var(--font-mono);font-size:13px;">$1</code>');

        // Line breaks
        html = html.replace(/\n/g, '<br>');

        return html;
    }

    function escapeHtml(text) {
        const div = document.createElement('div');
        div.textContent = text;
        return div.innerHTML;
    }

    // Focus input on load
    chatInput.focus();
});
