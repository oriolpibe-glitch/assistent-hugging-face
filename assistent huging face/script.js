class HuggingFaceChatBot {
    constructor() {
        this.apiKey = localStorage.getItem('hf_api_key') || '';
        this.model = localStorage.getItem('hf_model') || 'microsoft/DialoGPT-medium';
        this.conversationHistory = [];
        this.isConfigured = false;
    }

    saveConfig(apiKey, model) {
        this.apiKey = apiKey;
        this.model = model;
        localStorage.setItem('hf_api_key', apiKey);
        localStorage.setItem('hf_model', model);
        this.isConfigured = !!apiKey;
        return this.isConfigured;
    }

    async sendMessage(message) {
        if (!this.isConfigured) {
            throw new Error('API Key no configurada. Configura tu API key primero.');
        }

        console.log('Enviando mensaje al modelo:', this.model);
        console.log('API Key (primeros 10 chars):', this.apiKey.substring(0, 10) + '...');

        // Formato más simple para la API
        const payload = {
            inputs: {
                text: message,
                past_user_inputs: this.conversationHistory.filter((_, i) => i % 2 === 0).slice(-5),
                generated_responses: this.conversationHistory.filter((_, i) => i % 2 === 1).slice(-5)
            },
            parameters: {
                max_length: 150,
                temperature: 0.7,
                repetition_penalty: 1.2
            },
            options: {
                use_cache: false,
                wait_for_model: true
            }
        };

        console.log('Payload enviado:', JSON.stringify(payload));

        try {
            const response = await fetch(
                `https://api-inference.huggingface.co/models/${this.model}`,
                {
                    method: 'POST',
                    headers: {
                        'Authorization': `Bearer ${this.apiKey}`,
                        'Content-Type': 'application/json',
                        'Accept': 'application/json'
                    },
                    body: JSON.stringify(payload),
                    mode: 'cors'
                }
            );

            console.log('Respuesta status:', response.status);
            console.log('Respuesta headers:', response.headers);

            if (!response.ok) {
                let errorMsg = `Error ${response.status}: `;
                
                try {
                    const errorData = await response.json();
                    console.error('Error data:', errorData);
                    
                    if (errorData.error) {
                        errorMsg += errorData.error;
                    } else if (errorData.message) {
                        errorMsg += errorData.message;
                    } else if (response.status === 401) {
                        errorMsg += 'API Key inválida o expirada';
                    } else if (response.status === 503) {
                        errorMsg += 'Modelo cargando. Intenta de nuevo en 10-20 segundos';
                    } else if (response.status === 429) {
                        errorMsg += 'Límite de peticiones excedido. Espera un momento';
                    } else {
                        errorMsg += 'Error desconocido';
                    }
                } catch (e) {
                    errorMsg += await response.text();
                }
                
                throw new Error(errorMsg);
            }

            const result = await response.json();
            console.log('Resultado completo:', result);

            // Procesar la respuesta según el formato del modelo
            let botResponse = '';
            
            if (result.generated_text) {
                botResponse = result.generated_text;
            } else if (result[0] && result[0].generated_text) {
                botResponse = result[0].generated_text;
            } else if (result.conversation && result.conversation.generated_responses) {
                botResponse = result.conversation.generated_responses.slice(-1)[0];
            } else if (typeof result === 'string') {
                botResponse = result;
            } else {
                console.warn('Formato de respuesta no reconocido:', result);
                botResponse = 'Recibí una respuesta, pero en formato no esperado. Intenta con otro modelo.';
            }

            // Guardar en historial
            this.conversationHistory.push(message);
            this.conversationHistory.push(botResponse);

            // Limitar historial
            if (this.conversationHistory.length > 10) {
                this.conversationHistory = this.conversationHistory.slice(-10);
            }

            return botResponse;

        } catch (error) {
            console.error('Error completo:', error);
            
            // Manejar específicamente errores de red
            if (error.message.includes('Failed to fetch') || error.message.includes('NetworkError')) {
                throw new Error('Error de conexión. Verifica:\n1. Tu conexión a internet\n2. Si estás usando un servidor local (no file://)\n3. Que la API de Hugging Face esté disponible');
            }
            
            throw error;
        }
    }

    clearContext() {
        this.conversationHistory = [];
    }
}

// Instancia global del bot
const chatBot = new HuggingFaceChatBot();

// Elementos del DOM
const configPanel = document.getElementById('configPanel');
const configBtn = document.getElementById('configBtn');
const closeConfig = document.getElementById('closeConfig');
const apiKeyInput = document.getElementById('apiKey');
const toggleKeyBtn = document.getElementById('toggleKey');
const modelSelect = document.getElementById('modelSelect');
const saveConfigBtn = document.getElementById('saveConfig');
const clearChatBtn = document.getElementById('clearChat');
const chatMessages = document.getElementById('chatMessages');
const userInput = document.getElementById('userInput');
const sendBtn = document.getElementById('sendBtn');
const statusElement = document.getElementById('status');
const modelInfo = document.getElementById('modelInfo');
const loadingOverlay = document.getElementById('loadingOverlay');

// Variables de estado
let isConfigPanelOpen = false;

// Inicializar la aplicación
function initApp() {
    // Cargar configuración guardada
    const savedApiKey = localStorage.getItem('hf_api_key');
    const savedModel = localStorage.getItem('hf_model');
    
    if (savedApiKey) {
        apiKeyInput.value = savedApiKey;
        chatBot.apiKey = savedApiKey;
        chatBot.isConfigured = true;
    }
    
    if (savedModel) {
        modelSelect.value = savedModel;
        chatBot.model = savedModel;
    }
    
    updateUI();
    updateModelInfo();
    
    // Verificar si estamos en file://
    if (window.location.protocol === 'file:') {
        showWarning('⚠️ Estás ejecutando desde archivo local.\nAlgunas APIs pueden no funcionar.\nRecomiendo usar un servidor local.');
    }
}

// Mostrar advertencia
function showWarning(message) {
    const warningDiv = document.createElement('div');
    warningDiv.className = 'warning-message';
    warningDiv.style.cssText = `
        background: #fff3cd;
        border: 2px solid #ffeaa7;
        border-radius: 10px;
        padding: 15px;
        margin: 15px;
        color: #856404;
        text-align: center;
        font-weight: bold;
    `;
    warningDiv.textContent = message;
    document.querySelector('.chat-messages').prepend(warningDiv);
}

// Actualizar interfaz de usuario
function updateUI() {
    const isConfigured = chatBot.isConfigured;
    
    if (isConfigured) {
        userInput.disabled = false;
        sendBtn.disabled = false;
        statusElement.className = 'status online';
        statusElement.innerHTML = '<i class="fas fa-circle"></i> Conectado';
        userInput.placeholder = 'Escribe tu mensaje aquí...';
        userInput.focus();
    } else {
        userInput.disabled = true;
        sendBtn.disabled = true;
        statusElement.className = 'status offline';
        statusElement.innerHTML = '<i class="fas fa-circle"></i> Desconectado';
        userInput.placeholder = 'Configura tu API key primero...';
    }
}

// Actualizar información del modelo
function updateModelInfo() {
    const modelName = chatBot.model.split('/').pop();
    modelInfo.textContent = `Modelo: ${modelName}`;
}

// Mostrar/ocultar panel de configuración
function toggleConfigPanel() {
    if (window.innerWidth <= 768) {
        configPanel.classList.toggle('show');
    } else {
        if (isConfigPanelOpen) {
            configPanel.style.display = 'none';
        } else {
            configPanel.style.display = 'block';
        }
    }
    isConfigPanelOpen = !isConfigPanelOpen;
}

// Mostrar mensaje en el chat
function addMessage(message, isUser = false) {
    const messageDiv = document.createElement('div');
    messageDiv.className = `message ${isUser ? 'user' : 'bot'}`;
    
    const contentDiv = document.createElement('div');
    contentDiv.className = 'message-content';
    
    // Escapar HTML para seguridad
    const safeMessage = message
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#039;");
    
    const sender = isUser ? '👤 Tú' : '🤖 Bot';
    contentDiv.innerHTML = `<strong>${sender}:</strong> ${safeMessage}`;
    
    messageDiv.appendChild(contentDiv);
    chatMessages.appendChild(messageDiv);
    
    // Scroll al final
    chatMessages.scrollTop = chatMessages.scrollHeight;
}

// Mostrar overlay de carga
function showLoading() {
    loadingOverlay.style.display = 'flex';
}

function hideLoading() {
    loadingOverlay.style.display = 'none';
}

// Enviar mensaje
async function sendMessage() {
    const message = userInput.value.trim();
    if (!message || !chatBot.isConfigured) return;
    
    // Agregar mensaje del usuario
    addMessage(message, true);
    userInput.value = '';
    userInput.disabled = true;
    sendBtn.disabled = true;
    
    // Mostrar loading
    showLoading();
    
    try {
        // Enviar al bot
        const response = await chatBot.sendMessage(message);
        
        // Agregar respuesta del bot
        addMessage(response, false);
    } catch (error) {
        console.error('Error en sendMessage:', error);
        
        // Mostrar error detallado
        let errorMessage = `❌ ${error.message}`;
        
        // Sugerencias según el error
        if (error.message.includes('API Key inválida')) {
            errorMessage += '\n\n🔑 Verifica que tu API key sea correcta y no haya expirado.';
        } else if (error.message.includes('Modelo cargando')) {
            errorMessage += '\n\n⏳ Este modelo necesita cargarse. Intenta de nuevo en 10-20 segundos.';
            errorMessage += '\nTambién puedes probar con otro modelo.';
        } else if (error.message.includes('conexión')) {
            errorMessage += '\n\n🌐 Si estás usando file://, necesitas un servidor local.';
        }
        
        addMessage(errorMessage, false);
    } finally {
        hideLoading();
        userInput.disabled = false;
        sendBtn.disabled = false;
        userInput.focus();
    }
}

// Limpiar chat
function clearChat() {
    chatMessages.innerHTML = `
        <div class="welcome-message">
            <div class="message bot">
                <div class="message-content">
                    <strong>🤖 Chatbot:</strong> ¡Conversación reiniciada! ¿En qué puedo ayudarte?
                </div>
            </div>
        </div>
    `;
    chatBot.clearContext();
}

// Event Listeners
document.addEventListener('DOMContentLoaded', initApp);

configBtn.addEventListener('click', toggleConfigPanel);
closeConfig.addEventListener('click', toggleConfigPanel);

toggleKeyBtn.addEventListener('click', () => {
    const type = apiKeyInput.type === 'password' ? 'text' : 'password';
    apiKeyInput.type = type;
    toggleKeyBtn.innerHTML = type === 'password' 
        ? '<i class="fas fa-eye"></i>' 
        : '<i class="fas fa-eye-slash"></i>';
});

saveConfigBtn.addEventListener('click', () => {
    const apiKey = apiKeyInput.value.trim();
    const model = modelSelect.value;
    
    if (!apiKey) {
        alert('❌ Por favor ingresa una API Key');
        return;
    }
    
    if (!apiKey.startsWith('hf_')) {
        alert('❌ La API Key de Hugging Face debe comenzar con "hf_"');
        return;
    }
    
    const success = chatBot.saveConfig(apiKey, model);
    
    if (success) {
        alert('✅ Configuración guardada exitosamente\n\nModelo: ' + model.split('/').pop());
        updateUI();
        updateModelInfo();
        toggleConfigPanel();
        
        // Mensaje de bienvenida
        setTimeout(() => {
            addMessage('¡Hola! Estoy listo para chatear. ¿En qué puedo ayudarte?', false);
        }, 500);
    }
});

clearChatBtn.addEventListener('click', clearChat);

userInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        sendMessage();
    }
});

sendBtn.addEventListener('click', sendMessage);

// Actualizar UI cuando se redimensiona
window.addEventListener('resize', () => {
    if (window.innerWidth > 768) {
        configPanel.style.display = 'block';
    } else if (!isConfigPanelOpen) {
        configPanel.style.display = 'none';
    }
});

// Agregar algunos estilos adicionales
const style = document.createElement('style');
style.textContent = `
    .warning-message {
        background: #fff3cd;
        border: 2px solid #ffeaa7;
        border-radius: 10px;
        padding: 15px;
        margin: 15px;
        color: #856404;
        text-align: center;
        font-weight: bold;
        white-space: pre-line;
    }
    
    .config-panel {
        display: none;
    }
    
    @media (max-width: 768px) {
        .config-panel {
            position: fixed;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            z-index: 1000;
            transform: translateY(-100%);
            transition: transform 0.3s ease;
            display: block !important;
        }
        
        .config-panel.show {
            transform: translateY(0);
        }
    }
`;
document.head.appendChild(style);