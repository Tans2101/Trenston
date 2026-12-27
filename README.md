# Trenston

People in the Philippines giving things to each other. Anyone can look around by location. Members offer things they
don't need, others ask, the giver picks someone, they set a pickup in the chat and mark it collected.

The previous product (the CEO operating system) is kept on the `archive/trenston-final` branch.

- `backend/`: FastAPI and MongoDB. `server.py` holds the routes, `safety.py` the checks on what people write, `photos.py` the photo handling, `places.py` cities and distances, `helper.py` the optional AI photo check.
- `frontend/`: React, Vite and Tailwind.

## Run it locally

    cd backend && pip install -r requirements-dev.txt
    ENVIRONMENT=development DEV_AUTH=1 ADMIN_EMAILS=boss@example.com uvicorn server:app --port 8001
    cd frontend && yarn && VITE_DEV_AUTH=1 yarn start

Needs MongoDB on localhost. With `DEV_AUTH`, sign in by typing any name; `boss` is the admin.

## Tests

    cd backend && python -m pytest
    cd frontend && yarn test

## Running it

Admins are the emails in `ADMIN_EMAILS`. The queue, numbers and spreadsheet are at `/admin`.
Reminders and expiry notices run inside the API every 10 minutes (`run_nudges`), so there is no separate job to host.

The API checks its own database, photo storage and sign-in when it starts. Until they work, `/api/health`
answers 503, so Render keeps the previous version live. Admins see the same check on `/admin`.

## Towards a phone app

- Everything goes through `/api/v1`. Keep old versions working once an app is out, because phones don't all update.
- Sign-in uses a bearer token, not cookies, so an app can use the same endpoints. Set `NATIVE_APPS=1` on the API then.
- Set `VITE_API_URL` to the full API address to wrap this website as an app (for example with Capacitor).
- `notify()` in `server.py` is the one place that tells people things. Phone push goes there.
- The app stores ask for reporting, blocking, moderation and in-app account deletion. All four are built.

City data is from [GeoNames](https://www.geonames.org/), CC BY 4.0.
