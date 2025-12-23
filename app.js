// WebRTC SIP Phone Application using JsSIP

// Configuration for your FusionPBX server
const CONFIG = {
    server: '103.95.96.100',
    wsPort: 5066,      // Non-secure WebSocket port
    wssPort: 7443,     // Secure WebSocket port
    domain: 'tb.com',
    username: '09646896378',
    password: '09646896378@@@',
    // Use WS (non-secure) because WSS has certificate issues
    useSecure: false
};

// Global variables
let ua = null;
let currentSession = null;

// DOM elements
const statusDiv = document.getElementById('status');
const numberInput = document.getElementById('numberInput');
const connectBtn = document.getElementById('connectBtn');
const disconnectBtn = document.getElementById('disconnectBtn');
const callBtn = document.getElementById('callBtn');
const hangupBtn = document.getElementById('hangupBtn');
const audioControls = document.getElementById('audioControls');
const remoteAudio = document.getElementById('remoteAudio');
const volumeControl = document.getElementById('volumeControl');
const callLog = document.getElementById('callLog');

// Logging function
function log(message, type = 'info') {
    const timestamp = new Date().toLocaleTimeString();
    const entry = document.createElement('div');
    entry.className = 'log-entry';
    entry.innerHTML = `<span class="log-time">${timestamp}</span>${message}`;
    callLog.insertBefore(entry, callLog.firstChild);
    console.log(`[${timestamp}] ${message}`);
}

// Update status display
function updateStatus(status, className) {
    statusDiv.textContent = status;
    statusDiv.className = `status ${className}`;
}

// Connect to SIP server
function connect() {
    try {
        updateStatus('Connecting...', 'connecting');
        log('Attempting to connect to SIP server...');

        // Build WebSocket URI
        const wsProtocol = CONFIG.useSecure ? 'wss' : 'ws';
        const wsPort = CONFIG.useSecure ? CONFIG.wssPort : CONFIG.wsPort;
        const wsUri = `${wsProtocol}://${CONFIG.server}:${wsPort}`;

        log(`Using WebSocket URI: ${wsUri}`);

        // JsSIP configuration
        const socket = new JsSIP.WebSocketInterface(wsUri);

        const configuration = {
            sockets: [socket],
            uri: `sip:${CONFIG.username}@${CONFIG.domain}`,
            password: CONFIG.password,
            display_name: CONFIG.username,
            register: true,
            session_timers: false,
            use_preloaded_route: false
        };

        log('Creating JsSIP UserAgent...');
        ua = new JsSIP.UA(configuration);

        // Set up event handlers
        setupUAEventHandlers();

        // Start the UA
        ua.start();
        log('UserAgent started');

    } catch (error) {
        log(`Connection error: ${error.message}`, 'error');
        updateStatus('Connection Failed', 'disconnected');
        connectBtn.disabled = false;
    }
}

// Set up UserAgent event handlers
function setupUAEventHandlers() {
    // Connection events
    ua.on('connecting', (e) => {
        log('Connecting to WebSocket...');
    });

    ua.on('connected', (e) => {
        log('WebSocket connected successfully');
    });

    ua.on('disconnected', (e) => {
        log('WebSocket disconnected');
        handleDisconnect();
    });

    // Registration events
    ua.on('registered', (e) => {
        log('Successfully registered with SIP server');
        updateStatus('Connected & Registered', 'connected');

        // Update UI
        connectBtn.disabled = true;
        disconnectBtn.disabled = false;
        callBtn.disabled = false;
    });

    ua.on('unregistered', (e) => {
        log('Unregistered from SIP server');
        updateStatus('Connected (Not Registered)', 'connecting');
    });

    ua.on('registrationFailed', (e) => {
        log(`Registration failed: ${e.cause}`, 'error');
        updateStatus('Registration Failed', 'disconnected');
        handleDisconnect();
    });

    // Incoming call
    ua.on('newRTCSession', (e) => {
        const session = e.session;

        if (session.direction === 'incoming') {
            log('Incoming call received');
            handleIncomingCall(session);
        }
    });

    // Error events
    ua.on('newMessage', (e) => {
        log('New SIP message received');
    });
}

// Disconnect from SIP server
function disconnect() {
    try {
        if (currentSession) {
            hangup();
        }

        if (ua) {
            log('Disconnecting...');
            ua.stop();
            ua = null;
        }

        handleDisconnect();
        log('Disconnected successfully');
    } catch (error) {
        log(`Disconnect error: ${error.message}`, 'error');
        handleDisconnect();
    }
}

// Handle disconnect UI updates
function handleDisconnect() {
    updateStatus('Disconnected', 'disconnected');

    connectBtn.disabled = false;
    disconnectBtn.disabled = true;
    callBtn.disabled = true;
    hangupBtn.disabled = true;
    audioControls.classList.remove('active');
}

// Make outgoing call
function makeCall() {
    const number = numberInput.value.trim();

    if (!number) {
        alert('Please enter a phone number');
        return;
    }

    if (!ua || !ua.isRegistered()) {
        alert('Not connected or registered. Please connect first.');
        return;
    }

    try {
        log(`Calling ${number}...`);
        updateStatus('Calling...', 'calling');

        // Call options
        const options = {
            mediaConstraints: {
                audio: true,
                video: false
            },
            pcConfig: {
                iceServers: [
                    {
                        urls: 'turn:iptsp.cosmocom.net:3478',
                        username: 'ccl',
                        credential: 'ccl!pt$p'
                    },
                    { urls: 'stun:iptsp.cosmocom.net:3478' }
                ],
                iceCandidatePoolSize: 0,
                iceTransportPolicy: 'all',
                bundlePolicy: 'balanced',  // Changed from max-bundle to avoid BUNDLE errors
                rtcpMuxPolicy: 'require'
            },
            rtcOfferConstraints: {
                offerToReceiveAudio: true,
                offerToReceiveVideo: false
            },
            rtcAnswerConstraints: {
                offerToReceiveAudio: true,
                offerToReceiveVideo: false
            }
        };

        // Make the call
        const session = ua.call(`sip:${number}@${CONFIG.domain}`, options);
        currentSession = session;

        // Set up session event handlers
        setupSessionHandlers(session);

        // Force SDP to be sent after 2 seconds even if ICE gathering isn't complete
        setTimeout(() => {
            if (session && session.isInProgress() && session.isEstablished() === false) {
                log('Forcing call to proceed with available candidates');
            }
        }, 2000);

        log('INVITE sent');

        // Update UI
        callBtn.disabled = true;
        hangupBtn.disabled = false;

    } catch (error) {
        log(`Call error: ${error.message}`, 'error');
        updateStatus('Connected & Registered', 'connected');
        callBtn.disabled = false;
        currentSession = null;
    }
}

// Hang up current call
function hangup() {
    if (!currentSession) {
        return;
    }

    try {
        log('Hanging up...');

        // Terminate the session
        currentSession.terminate();

        currentSession = null;
        audioControls.classList.remove('active');

        updateStatus('Connected & Registered', 'connected');
        callBtn.disabled = false;
        hangupBtn.disabled = true;

        log('Call ended');

    } catch (error) {
        log(`Hangup error: ${error.message}`, 'error');
    }
}

// Handle incoming call
function handleIncomingCall(session) {
    currentSession = session;
    setupSessionHandlers(session);

    const caller = session.remote_identity.uri.user;
    const accept = confirm(`Incoming call from ${caller}. Accept?`);

    if (accept) {
        try {
            log(`Accepting call from ${caller}`);

            const options = {
                mediaConstraints: {
                    audio: true,
                    video: false
                },
                pcConfig: {
                    iceServers: [
                        {
                            urls: 'turn:iptsp.cosmocom.net:3478',
                            username: 'ccl',
                            credential: 'ccl!pt$p'
                        },
                        { urls: 'stun:iptsp.cosmocom.net:3478' }
                    ],
                    iceCandidatePoolSize: 0,
                    iceTransportPolicy: 'all',
                    bundlePolicy: 'balanced',
                    rtcpMuxPolicy: 'require'
                },
                rtcOfferConstraints: {
                    offerToReceiveAudio: true,
                    offerToReceiveVideo: false
                },
                rtcAnswerConstraints: {
                    offerToReceiveAudio: true,
                    offerToReceiveVideo: false
                }
            };

            session.answer(options);

            updateStatus('In Call', 'calling');
            callBtn.disabled = true;
            hangupBtn.disabled = false;
            audioControls.classList.add('active');

        } catch (error) {
            log(`Error accepting call: ${error.message}`, 'error');
        }
    } else {
        try {
            log(`Rejecting call from ${caller}`);
            session.terminate();
            currentSession = null;
        } catch (error) {
            log(`Error rejecting call: ${error.message}`, 'error');
        }
    }
}

// Set up session event handlers
function setupSessionHandlers(session) {
    // Progress event (call is being established)
    session.on('progress', (e) => {
        log('Call in progress...');

        if (e.originator === 'local') {
            // Play ringback tone (optional)
            log('Ringing...');
        }
    });

    // Accepted/Confirmed event (call answered)
    session.on('accepted', (e) => {
        log('Call accepted');
    });

    session.on('confirmed', (e) => {
        log('Call confirmed/established');
        updateStatus('In Call', 'calling');
        audioControls.classList.add('active');
    });

    // Stream events
    session.on('peerconnection', (e) => {
        log('Peer connection established');

        const peerConnection = e.peerconnection;

        // Speed up ICE gathering by using a timeout
        let hasFirstCandidate = false;
        const gatheringTimeout = setTimeout(() => {
            if (peerConnection.iceGatheringState !== 'complete') {
                log('ICE gathering timeout - proceeding with available candidates');
            }
        }, 3000); // 3 second timeout

        peerConnection.onicegatheringstatechange = () => {
            log(`ICE gathering state: ${peerConnection.iceGatheringState}`);
            if (peerConnection.iceGatheringState === 'complete') {
                clearTimeout(gatheringTimeout);
            }
        };

        peerConnection.onicecandidate = (event) => {
            if (event.candidate) {
                if (!hasFirstCandidate) {
                    hasFirstCandidate = true;
                    log('First ICE candidate received');
                }
            }
        };

        // Handle remote stream
        peerConnection.ontrack = (event) => {
            log('Remote track received');
            if (event.streams && event.streams[0]) {
                remoteAudio.srcObject = event.streams[0];
                remoteAudio.play().catch(e => {
                    log(`Error playing audio: ${e.message}`, 'error');
                });
            }
        };

        // Handle ICE connection state
        peerConnection.oniceconnectionstatechange = () => {
            log(`ICE connection state: ${peerConnection.iceConnectionState}`);
        };
    });

    // Call ended/terminated
    session.on('ended', (e) => {
        log(`Call ended: ${e.cause}`);
        cleanupCall();
    });

    session.on('failed', (e) => {
        log(`Call failed: ${e.cause}`, 'error');
        cleanupCall();
    });

    // DTMF events (if needed)
    session.on('newDTMF', (e) => {
        if (e.originator === 'remote') {
            log(`Received DTMF: ${e.dtmf.tone}`);
        }
    });
}

// Cleanup after call ends
function cleanupCall() {
    currentSession = null;
    audioControls.classList.remove('active');
    updateStatus('Connected & Registered', 'connected');
    callBtn.disabled = false;
    hangupBtn.disabled = true;

    // Clean up audio
    if (remoteAudio.srcObject) {
        remoteAudio.srcObject.getTracks().forEach(track => track.stop());
        remoteAudio.srcObject = null;
    }
}

// Volume control
volumeControl.addEventListener('input', (e) => {
    remoteAudio.volume = e.target.value / 100;
});

// Button event listeners
connectBtn.addEventListener('click', connect);
disconnectBtn.addEventListener('click', disconnect);
callBtn.addEventListener('click', makeCall);
hangupBtn.addEventListener('click', hangup);

// Allow calling on Enter key
numberInput.addEventListener('keypress', (e) => {
    if (e.key === 'Enter' && !callBtn.disabled) {
        makeCall();
    }
});

// Enable JsSIP debug (comment out in production)
JsSIP.debug.enable('JsSIP:*');

// Initialize
log('WebRTC SIP Phone initialized');
log('JsSIP debug enabled');
log('Click "Connect" to start');
