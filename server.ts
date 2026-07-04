import express from 'express';
import path from 'path';
import dotenv from 'dotenv';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';

dotenv.config();

const app = express();
app.use(express.json({ limit: '10mb' }));

const PORT = 3000;

// Shared Gemini client utility with User-Agent required for AI Studio telemetry
const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: {
    headers: {
      'User-Agent': 'aistudio-build',
    }
  }
});

// API endpoint for Google Maps Grounding assistant
app.post('/api/safe-places', async (req, res) => {
  const { lat, lng, query } = req.body;
  
  if (!lat || !lng) {
    return res.status(400).json({ error: 'Missing latitude or longitude coordinate parameters.' });
  }

  const searchQuery = query || "What are the nearest secure public places, police stations, or support services near me?";

  console.log(`[Gemini Maps Grounding] Query: "${searchQuery}" at [${lat}, ${lng}]`);

  try {
    const response = await ai.models.generateContent({
      model: "gemini-3.5-flash",
      contents: searchQuery,
      config: {
        tools: [{ googleMaps: {} }],
        toolConfig: {
          retrievalConfig: {
            latLng: {
              latitude: Number(lat),
              longitude: Number(lng)
            }
          }
        }
      }
    });

    const text = response.text || "";
    const groundingChunks = response.candidates?.[0]?.groundingMetadata?.groundingChunks || [];

    // Extract any search/maps references
    const references = groundingChunks.map((chunk: any) => {
      if (chunk.maps) {
        return {
          title: chunk.maps.title,
          uri: chunk.maps.uri
        };
      } else if (chunk.web) {
        return {
          title: chunk.web.title,
          uri: chunk.web.uri
        };
      }
      return null;
    }).filter(Boolean);

    res.json({
      text,
      references
    });
  } catch (error: any) {
    console.warn('[Gemini Maps Grounding] Grounding failed or quota exceeded. Executing fallback without grounding:', error.message || error);
    
    try {
      // Direct text fallback containing coordinates and the user request
      const fallbackPrompt = `You are a real-time emergency safety assistant. A user is currently located at:
Latitude: ${lat}
Longitude: ${lng}

The live Google Maps Grounding service is temporarily rate-limited or unavailable.
Please answer the user's safety search query by giving them general safety advice, lists of typical secure facilities to look for (such as police stations, fire stations, 24/7 convenience stores, hospitals, or public buildings), and instructions on how to locate them.

Explain that they can use the direct 'Google Maps Link' or 'Live Breadcrumb Map' on their SOS dashboard to open real-time navigation/routing on their device immediately.

User's safety inquiry: "${searchQuery}"`;

      const fallbackResponse = await ai.models.generateContent({
        model: "gemini-3.5-flash",
        contents: fallbackPrompt,
      });

      const fallbackText = (fallbackResponse.text || "") + 
        "\n\n*(Note: Live Google Maps grounding is temporarily rate-limited. Standard emergency advice has been generated as a backup. You can click any direct Map link or view the Breadcrumb Map above to see live coordinates and route to safety.)*";

      res.json({
        text: fallbackText,
        references: []
      });
    } catch (fallbackError: any) {
      console.error('[Gemini Fallback] Standard generation also failed:', fallbackError);
      res.status(500).json({ 
        error: 'Failed to retrieve safety information from Gemini.',
        details: fallbackError.message 
      });
    }
  }
});

// API endpoint for automatic SMS sender to emergency contacts (Real Twilio Integration with graceful Simulation fallback)
app.post('/api/send-sms', async (req, res) => {
  try {
    const { phone, name, message, twilioSid, twilioToken, twilioFrom } = req.body;

    if (!phone || !message) {
      return res.status(400).json({ error: 'Missing phone number or message payload parameters.' });
    }

    const accountSid = twilioSid || process.env.TWILIO_ACCOUNT_SID;
    const authToken = twilioToken || process.env.TWILIO_AUTH_TOKEN;
    const fromNumber = twilioFrom || process.env.TWILIO_FROM_NUMBER;

    if (accountSid && authToken && fromNumber) {
      console.log(`[Twilio SMS Dispatcher] Transmitting REAL emergency payload to ${name || 'Contact'} (${phone})...`);
      
      const authString = Buffer.from(`${accountSid}:${authToken}`).toString('base64');
      const twilioUrl = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;

      const response = await fetch(twilioUrl, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'Authorization': `Basic ${authString}`
        },
        body: new URLSearchParams({
          To: phone,
          From: fromNumber,
          Body: message
        })
      });

      const responseData = await response.json() as any;

      if (!response.ok) {
        console.error('[Twilio Error Response]:', responseData);
        let errorMsg = 'Twilio Gateway returned an error. Verify credentials.';
        
        if (responseData.code === 21608) {
          errorMsg = `Twilio Trial Constraint: The recipient's number is unverified. To send messages in trial mode, you must first verify this phone number in your Twilio Console (Console > Phone Numbers > Verified Caller IDs).`;
        } else if (responseData.message) {
          errorMsg = `Twilio Error ${responseData.code || ''}: ${responseData.message}`;
        }

        return res.status(502).json({
          error: errorMsg,
          details: responseData.message || 'Unknown carrier transmission error.',
          code: responseData.code
        });
      }

      console.log(`[Twilio SMS Success] Message queued with SID: ${responseData.sid}`);
      return res.json({
        success: true,
        simulated: false,
        sid: responseData.sid,
        status: responseData.status
      });
    } else {
      // Graceful local simulation fallback when keys are absent
      console.log(`[Simulated Carrier Relay] Sending emergency message to ${name || 'Guardian'} (${phone}): "${message}"`);
      return res.json({
        success: true,
        simulated: true,
        note: 'Twilio keys not configured in server environment. Running in secure simulated backup relay.'
      });
    }
  } catch (error: any) {
    console.error('Error invoking SMS Dispatcher:', error);
    res.status(500).json({
      error: 'Failed to process automated SMS carrier gateway request.',
      details: error.message
    });
  }
});

// Setup Vite Dev server middleware or static directory serving
async function bootstrap() {
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
    console.log('Vite middleware mounted successfully (Development).');
  } else {
    const distPath = path.join(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
    console.log('Serving production static build from:', distPath);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[SafeLink Server] Running on http://0.0.0.0:${PORT}`);
  });
}

bootstrap();
