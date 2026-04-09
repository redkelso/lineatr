# Bible App — live manuscript variant build

## What this build does
- Keeps the bundled KJV text and local variant notes.
- Adds live variant lookups through a backend `/api/variants` route.
- Highlights variant phrases inline inside the verse when a match is found.
- Makes Eve prefer a more natural female English browser voice when the device offers one.
- Eve now reads only the text words, not verse numbers or references.

## Before you run it
This app now needs a backend server for live variant search.

Create a `.env` file in the project root based on `.env.example` and add your Anthropic API key.

## Run locally
1. Unzip the project.
2. In the project root, run:
   - `npm install`
   - `npm start`
3. Open `http://localhost:3000`

## GitHub
GitHub is fine for storing the code, but the live variant search will not run on GitHub Pages by itself because the `/api/variants` endpoint needs Node on the server side.

## Deploy
Use a Node-capable host such as Render, Railway, Fly.io, or a VPS.
