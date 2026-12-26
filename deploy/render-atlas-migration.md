# Production hosting: Render + MongoDB Atlas

The Railway workspace for this project is in an expired trial and both its backend and MongoDB services are offline. The `render.yaml` Blueprint prepares a free Render web service and external MongoDB Atlas cluster; it does not create accounts or provision cloud resources.

## Create the replacement database

1. Create a MongoDB Atlas Free cluster (M0) in a nearby supported region. The free tier is limited to 512 MB, so it suits a small demo and may need an upgrade as the project grows.
2. Create a database user with a strong password and allow the Render service to reach the cluster. Keep the generated connection string private.
3. Set the Render variable `SPRING_DATA_MONGODB_URI` to that connection string, including the `gestion_charite` database name.

## Deploy the backend

1. Connect the GitHub repository to Render and deploy the Blueprint in `render.yaml`.
2. Keep the Blueprint on the `free` web service plan. Render Free services sleep after inactivity and can take a while to wake on the next request; they do not meet a strict always-on requirement.
3. Enter the private variables requested by the Blueprint: Mongo URI, admin email/password, frontend URL, and any OAuth/payment credentials that should be active in production.
4. Set `GOOGLE_REDIRECT_URI` to `https://<render-service-domain>/api/auth/google/callback` after Render assigns the service domain.
5. Wait for `/actuator/health/readiness` to report healthy, then set Vercel's `VITE_API_URL` to `https://<render-service-domain>/api` and redeploy the frontend.

## Preserve existing MongoDB data

The current Railway MongoDB service is offline, so its database cannot be exported from this session. Do not replace it with a blank Atlas cluster if its existing data is needed. First restore access to Railway, export the database with `mongodump`, then import it into Atlas with `mongorestore`. The application's demo seeder now skips itself when it sees existing categories, organizations, or charity actions, so normal restarts won't erase those records.

Local Docker Compose can seed the configured administrator on startup by setting `ADMIN_EMAIL` and `ADMIN_PASSWORD` in the ignored root `.env` file. The password is stored in MongoDB using BCrypt. Set the same values as private environment variables on the production host; never commit them.
