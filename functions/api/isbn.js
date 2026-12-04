// Cloudflare-Pages-Version der Nationalbibliothek-Abfrage (gleiche Logik wie die Netlify-Funktion).
import handler from '../../netlify/functions/isbn.mjs';
export const onRequest = ({ request }) => handler(request);
