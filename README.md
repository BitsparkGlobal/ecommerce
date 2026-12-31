# Bitspark Commerce starter

One GitHub repository, two independent Node.js 24 apps. The landing page checks the API from the browser. Replace it with your storefront when ready.

## Run locally

Install Node.js 24 and Git. Open two terminals in the extracted ecommerce folder.

Terminal 1

    cd backend
    npm ci
    npm run dev

Terminal 2

    cd frontend
    npm ci
    npm run dev

Open http://localhost:3000 and check for Connected. The API is at http://localhost:4000/api/health. Development defaults require no .env file.

## First push

Create an empty private repository called ecommerce under your personal GitHub account. Leave the README, license and gitignore options unchecked. In the extracted ecommerce directory containing both apps, replace YOUR_USERNAME and run

    git init -b main
    git add .
    git commit -m "Initialize Bitspark frontend and API"
    git remote add origin https://github.com/YOUR_USERNAME/ecommerce.git
    git push -u origin main

Check that frontend, backend and .github appear at the repository root. Invite teammates through repository Settings > Collaborators.

## Hostinger Business

Check that you have room for two websites. Each subdomain must be a standalone website. If already in use, back up existing files and DNS settings before changing anything. Use temporary domains for testing if necessary. Leave the main site alone.

In hPanel go to Websites > Add website > I need a new site > Web app. Import your Git repository, authorize GitHub for this repository, choose main and select the app root. Repeat for the second app. Deploy the API first.

| Setting | API | Website |
|---|---|---|
| Domain | ecommercebac.bitsparkglobal.com | ecommerce.bitsparkglobal.com |
| Root directory | backend | frontend |
| Framework | NestJS | Next.js |
| Node.js | 24.x | 24.x |
| Package manager | npm | npm |
| Build | npm run build | npm run build |
| Output | dist | .next |
| Entry relative to app root | dist/main.js | Use Next.js preset |
| Start if requested | npm start | npm start |
| Environment variable | FRONTEND_URL=https://ecommerce.bitsparkglobal.com | NEXT_PUBLIC_API_URL=https://ecommercebac.bitsparkglobal.com |

Use the npm install step with development dependencies included for TypeScript compilation. If configuring install manually use npm ci --include=dev. Leave PORT to the host. Set the variables before building, without trailing slashes. Never put secrets in NEXT_PUBLIC_ variables. Redeploy after changes.

Follow any DNS instructions shown for each hostname in hPanel. Confirm HTTPS works on both. Visit https://ecommercebac.bitsparkglobal.com/api/health and expect {"status":"ok","service":"bitspark-api"}. Visit https://ecommerce.bitsparkglobal.com and check for Connected. If the API opens but the page reports Unavailable, verify both URLs, HTTPS and browser CORS errors.

## Team workflow

Use feature branches and pull requests. The included Actions workflow builds and checks both servers. Wait for green checks before merging. Hostinger watches main independently and can start both deployments as soon as main changes. A failed Actions check alone will not block a direct push. Check both deployment logs after merging. To verify automation, change the page heading and merge it. To roll back a normal commit, use git revert with its commit ID and push the revert.

[Hostinger Node.js setup](https://www.hostinger.com/support/how-to-deploy-a-nodejs-website-in-hostinger/) · [Monorepo guide](https://www.hostinger.com/support/how-to-deploy-monorepos-with-npm-yarn-or-pnpm-on-hostinger/)
