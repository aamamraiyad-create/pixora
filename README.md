# PIXORA AI Studio

A real full-stack image generation and editing app.

## What it includes
- Real image generation with the OpenAI Images API.
- Real image editing from an uploaded PNG/JPEG/WebP image.
- Prompt is passed to the image model without unrelated example subjects being appended.
- Email/password sign-up and sign-in using Supabase Auth.
- Private image storage and per-user generation history using Supabase Storage + Postgres RLS.
- Arabic, English, and French interface.
- Full-size preview, download, favorites, and delete.
- API key stays on the server, never in browser code.

## Requirements
- Node.js 20 or newer.
- An OpenAI API project with image model access and API billing configured by an adult/guardian where needed.
- A Supabase project.

## Setup

1. Create a Supabase project.
2. In Supabase Dashboard, open SQL Editor and run all of `supabase.sql`.
3. In Supabase Authentication settings, enable Email provider. For real email verification, keep email confirmations enabled and configure an SMTP provider if your project requires one.
4. Copy the Supabase Project URL and anon/public key from Project Settings → API.
5. Copy `.env.example` to `.env` and fill in:
   - `OPENAI_API_KEY` (server secret only)
   - `SUPABASE_URL`
   - `SUPABASE_ANON_KEY`
6. Install dependencies and start:

```bash
npm install
npm start
```

7. Open `http://localhost:3000`.

## Important security notes
- Never paste the OpenAI API key into `public/index.html`, browser developer tools, or a public repository.
- Never use a Supabase service-role key in the browser. This app only exposes the anon key to the client and enforces row-level security.
- The image API may require organization verification and has usage-based costs. Configure spend limits and monitor usage.
- This starter stores image files in a private Supabase Storage bucket. The user's history is scoped by Supabase RLS.

## Model configuration
Defaults:
- Generation: `gpt-image-2.5-flare`
- Editing: `gpt-image-2.5-sunburst`
- Optional precise generation: `gpt-image-2.5-sunburst`

You can change them in `.env` if your API project has access to another supported model.

## Testing
Run `npm run check` for a JavaScript syntax check. `GET /api/health` reports whether environment variables are present. A real image test requires valid API credentials, model access, and available API billing.
