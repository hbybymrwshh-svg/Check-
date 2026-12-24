// Netlify Serverless Function: AI Proof Verification using Gemini API
// Set GEMINI_API_KEY in Netlify -> Site Configuration -> Environment Variables

export async function handler(event) {
  if (event.httpMethod === 'OPTIONS') {
    return { statusCode: 204, body: '' };
  }
  if (event.httpMethod !== 'POST') {
    return {
      statusCode: 405,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Method Not Allowed' }),
    };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      statusCode: 503,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'GEMINI_API_KEY not configured' }),
    };
  }

  try {
    const body = JSON.parse(event.body || '{}');
    const habitName = String(body.habitName || '').trim();
    const habitGoal = String(body.habitGoal || '').trim();
    const proofType = String(body.proofType || 'photo');
    const note = String(body.note || '').trim();
    const photoDataUrl = String(body.photoDataUrl || '');

    const promptText = [
      'أنت مدقق صارم ولكن عادل لإثبات إنجاز العادات اليومية.',
      `العادة: ${habitName}`,
      habitGoal ? `الهدف: ${habitGoal}` : '',
      `نوع الدليل المطلوب: ${proofType}`,
      note ? `النص المرسل من المستخدم: "${note}"` : '',
      '',
      'تحقق هل الصورة (إن وجدت) والنص (إن وجد) منطقيان ومرتبطان فعلياً بإنجاز هذه العادة؟',
      '- ارفض الصور العشوائية، المظلمة، الفارغة، الميمز، أو التي لا علاقة لها بالعادة.',
      '- ارفض النصوص العشوائية أو المكررة أو غير المرتبطة بالعادة.',
      'أرجع JSON فقط بهذا الشكل بدون أي نص إضافي:',
      '{"valid": true أو false, "confidence": رقم من 0 إلى 100, "reason": "سبب قصير وواضح باللهجة العربية المفهومة"}',
    ].filter(Boolean).join('\n');

    const parts = [{ text: promptText }];

    if (photoDataUrl.startsWith('data:image/')) {
      const match = photoDataUrl.match(/^data:(image\/[a-zA-Z0-9+.-]+);base64,(.+)$/);
      if (match) {
        parts.push({
          inlineData: {
            mimeType: match[1],
            data: match[2],
          },
        });
      }
    }

    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`;
    const res = await fetch(geminiUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        contents: [{ parts }],
        generationConfig: {
          temperature: 0.1,
          responseMimeType: 'application/json',
        },
      }),
    });

    if (!res.ok) {
      return {
        statusCode: 502,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ error: 'Gemini API request failed' }),
      };
    }

    const data = await res.json();
    const rawText = data?.candidates?.[0]?.content?.parts?.[0]?.text || '{}';
    const parsed = JSON.parse(rawText);

    return {
      statusCode: 200,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        valid: Boolean(parsed.valid),
        confidence: Math.max(0, Math.min(100, Number(parsed.confidence) || 0)),
        reason: String(parsed.reason || '').slice(0, 180),
      }),
    };
  } catch (err) {
    return {
      statusCode: 500,
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ error: 'Verification error' }),
    };
  }
}
