# Trenston giveaway board

People in one school or building give things away for free. Members post an item, others ask for it,
the giver picks someone, they chat, meet at an agreed pickup spot and mark it collected.

The previous product (the CEO operating system) is kept on the `archive/trenston-final` branch.

- `backend/`: FastAPI and MongoDB. `server.py` holds the routes, `safety.py` the checks on what people write, `photos.py` the photo handling.
- `frontend/`: React, Vite and Tailwind.

## Run it locally

    cd backend && pip install -r requirements-dev.txt
    ENVIRONMENT=development DEV_AUTH=1 ADMIN_EMAILS=boss@example.com uvicorn server:app --port 8001
    cd frontend && yarn && VITE_DEV_AUTH=1 yarn start

Needs MongoDB on localhost. With `DEV_AUTH`, sign in by typing any name; `boss` is the admin.

## Tests

    cd backend && python -m pytest
    cd frontend && yarn test

## Starting a community

Sign in with an email listed in `ADMIN_EMAILS`, open `/admin`, add the community and its pickup spots, then share the invite link.
