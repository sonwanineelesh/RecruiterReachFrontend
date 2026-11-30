# RecruiterReach

A React and Vite frontend for preparing, previewing, and sending job application emails to recruiters.

## Run locally

```bash
npm install
npm run dev
```

By default, Vite proxies `/api` requests to `http://localhost:8080`.

## Deploy to Vercel

Import this repository into Vercel with the project root as the **Root Directory**. Vercel detects the Vite build; the output directory is `dist`.

Set the `VITE_API_BASE_URL` environment variable to the public base URL of the Spring Boot backend, for example `https://your-api.onrender.com`. Redeploy after setting or changing this variable.

Configure the backend's `CORS_ORIGIN` to the exact URL of this Vercel deployment. Keep SMTP credentials in the backend's environment variables; never add them to this frontend repository.
