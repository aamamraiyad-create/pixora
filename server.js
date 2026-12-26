import 'dotenv/config';
import express from 'express';
import helmet from 'helmet';
import multer from 'multer';
import rateLimit from 'express-rate-limit';
import OpenAI, { toFile } from 'openai';
import { createClient } from '@supabase/supabase-js';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const app = express();
const port = Number(process.env.PORT || 3000);
const openaiKey = process.env.OPENAI_API_KEY;
const supabaseUrl = process.env.SUPABASE_URL;
const supabaseAnonKey = process.env.SUPABASE_ANON_KEY;
const generationModel = process.env.IMAGE_GENERATION_MODEL || 'gpt-image-2.5-flare';
const editModel = process.env.IMAGE_EDIT_MODEL || 'gpt-image-2.5-sunburst';
const preciseGenerationModel = process.env.IMAGE_PRECISE_MODEL || 'gpt-image-2.5-sunburst';

app.disable('x-powered-by');
app.use(helmet({
  crossOriginResourcePolicy: { policy: 'cross-origin' },
  contentSecurityPolicy: {
    directives: {
      defaultSrc: ["'self'"],
      scriptSrc: ["'self'", 'https://cdn.jsdelivr.net', 'https://esm.sh'],
      styleSrc: ["'self'", "'unsafe-inline'"],
      imgSrc: ["'self'", 'data:', 'blob:', 'https://*.supabase.co'],
      connectSrc: ["'self'", 'https://*.supabase.co'],
      fontSrc: ["'self'", 'data:'],
      objectSrc: ["'none'"],
      upgradeInsecureRequests: []
    }
  }
}));
app.use(express.json({ limit: '2mb' }));
app.use(express.static(path.join(__dirname, 'public')));

const openai = openaiKey ? new OpenAI({ apiKey: openaiKey, timeout: 180000, maxRetries: 1 }) : null;
const supabaseAuth = (supabaseUrl && supabaseAnonKey)
  ? createClient(supabaseUrl, supabaseAnonKey, { auth: { persistSession: false, autoRefreshToken: false } })
  : null;

const generationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 8,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'وصلت إلى حد الطلبات المؤقت. انتظر قليلاً ثم حاول مجدداً.' }
});

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 20 * 1024 * 1024, files: 1 },
  fileFilter: (_req, file, cb) => {
    const allowed = ['image/png', 'image/jpeg', 'image/webp'];
    cb(allowed.includes(file.mimetype) ? null : new Error('يسمح فقط بصور PNG أو JPEG أو WebP.'), allowed.includes(file.mimetype));
  }
});

function requireConfiguration(_req, res, next) {
  if (!openai) return res.status(503).json({ error: 'الخادم لم تتم تهيئته بمفتاح OpenAI. أضف OPENAI_API_KEY إلى ملف البيئة ثم أعد التشغيل.' });
  if (!supabaseAuth) return res.status(503).json({ error: 'الخادم يحتاج إعداد SUPABASE_URL و SUPABASE_ANON_KEY.' });
  next();
}

async function requireUser(req, res, next) {
  try {
    const header = req.headers.authorization || '';
    const token = header.startsWith('Bearer ') ? header.slice(7) : '';
    if (!token) return res.status(401).json({ error: 'سجّل الدخول أولاً.' });
    const { data, error } = await supabaseAuth.auth.getUser(token);
    if (error || !data?.user) return res.status(401).json({ error: 'انتهت جلسة الدخول. سجّل الدخول مجدداً.' });
    req.user = data.user;
    next();
  } catch {
    res.status(401).json({ error: 'تعذر التحقق من جلسة المستخدم.' });
  }
}

function validatePrompt(prompt) {
  return typeof prompt === 'string' && prompt.trim().length >= 2 && prompt.trim().length <= 5000;
}
function validateSize(size) {
  return ['1024x1024', '1536x1024', '1024x1536', 'auto'].includes(size) ? size : '1024x1024';
}
function validateQuality(quality) {
  return ['low', 'medium', 'high', 'auto'].includes(quality) ? quality : 'medium';
}
function noImage(res) {
  return res.status(502).json({ error: 'لم يُرجع محرك الصور ملفاً. حاول مرة أخرى أو تحقق من صلاحية النموذج وحالة حساب API.' });
}

app.get('/api/config', (_req, res) => {
  res.json({
    supabaseUrl: supabaseUrl || '',
    supabaseAnonKey: supabaseAnonKey || '',
    configured: Boolean(openai && supabaseUrl && supabaseAnonKey)
  });
});

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, openaiConfigured: Boolean(openai), authConfigured: Boolean(supabaseAuth), generationModel, editModel });
});

app.post('/api/generate', generationLimiter, requireConfiguration, requireUser, async (req, res) => {
  try {
    const { prompt, size, quality, model } = req.body || {};
    if (!validatePrompt(prompt)) return res.status(400).json({ error: 'اكتب وصفاً من حرفين إلى 5000 حرف.' });

    // Pass the user's description directly. Do not add unrelated sample subjects or hidden prompt templates.
    const selectedModel = model === 'sunburst' ? preciseGenerationModel : generationModel;
    const response = await openai.images.generate({
      model: selectedModel,
      prompt: `Follow the user's image description precisely. Do not introduce unrelated subjects, objects, animals, text, or scenes that were not requested. User description: ${prompt.trim()}`,
      size: validateSize(size),
      quality: validateQuality(quality),
      n: 1,
      output_format: 'png'
    });
    const b64 = response.data?.[0]?.b64_json;
    if (!b64) return noImage(res);
    res.json({ image: `data:image/png;base64,${b64}`, model: selectedModel });
  } catch (error) {
    console.error('Image generation error:', error?.status || '', error?.message || error);
    const status = Number(error?.status) >= 400 && Number(error?.status) < 600 ? Number(error.status) : 502;
    const message = status === 401 ? 'مفتاح API غير صحيح.'
      : status === 403 ? 'هذا النموذج غير متاح لهذا المشروع أو يحتاج تحقق المؤسسة.'
      : status === 429 ? 'تم تجاوز حد الاستخدام أو الرصيد المتاح. حاول لاحقاً.'
      : status === 400 ? 'رفض المحرك الطلب. تحقق من الوصف أو إعدادات الصورة.'
      : 'تعذر توليد الصورة من المحرك. راجع إعدادات الخادم وحاول مجدداً.';
    res.status(status).json({ error: message, requestId: error?.request_id || null });
  }
});

app.post('/api/edit', generationLimiter, requireConfiguration, requireUser, upload.single('image'), async (req, res) => {
  try {
    const prompt = req.body?.prompt;
    if (!validatePrompt(prompt)) return res.status(400).json({ error: 'اكتب وصف التعديل المطلوب.' });
    if (!req.file) return res.status(400).json({ error: 'ارفع صورة أولاً.' });

    const imageFile = await toFile(req.file.buffer, req.file.originalname || 'source-image', { type: req.file.mimetype });
    const response = await openai.images.edit({
      model: editModel,
      image: imageFile,
      prompt: `Edit the supplied image according to the user's instructions. Make only the requested changes. Preserve all unmentioned people, objects, identity, composition, and details as closely as possible. User instructions: ${prompt.trim()}`,
      size: validateSize(req.body?.size),
      quality: validateQuality(req.body?.quality),
      output_format: 'png'
    });
    const b64 = response.data?.[0]?.b64_json;
    if (!b64) return noImage(res);
    res.json({ image: `data:image/png;base64,${b64}`, model: editModel });
  } catch (error) {
    console.error('Image edit error:', error?.status || '', error?.message || error);
    const status = Number(error?.status) >= 400 && Number(error.status) < 600 ? Number(error.status) : 502;
    const message = status === 401 ? 'مفتاح API غير صحيح.'
      : status === 403 ? 'نموذج التعديل غير متاح لهذا المشروع.'
      : status === 429 ? 'تم تجاوز حد الاستخدام أو الرصيد المتاح. حاول لاحقاً.'
      : status === 400 ? 'تعذر قبول الصورة أو وصف التعديل. جرّب صورة PNG أو JPEG أو WebP.'
      : 'تعذر تعديل الصورة. تحقق من إعدادات الخادم وحاول مجدداً.';
    res.status(status).json({ error: message, requestId: error?.request_id || null });
  }
});

app.use((err, _req, res, _next) => {
  console.error('Server error:', err?.message || err);
  if (err instanceof multer.MulterError && err.code === 'LIMIT_FILE_SIZE') {
    return res.status(413).json({ error: 'حجم الصورة أكبر من 20 ميغابايت.' });
  }
  res.status(400).json({ error: err?.message || 'طلب غير صالح.' });
});

app.listen(port, () => {
  console.log(`PIXORA AI is running at http://localhost:${port}`);
  if (!openai) console.warn('Missing OPENAI_API_KEY. Add it to .env');
  if (!supabaseAuth) console.warn('Missing Supabase settings. Add SUPABASE_URL and SUPABASE_ANON_KEY to .env');
});
