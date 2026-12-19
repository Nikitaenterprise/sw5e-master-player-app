// Entry of the look gallery page, looks.html (F-189).
import { createRoot } from 'react-dom/client';
import { Gallery } from './Gallery.js';
import { LOOKS } from './variants/index.js';
import './gallery.css';

const root = document.getElementById('root');
if (root === null) throw new Error('немає #root у looks.html');
createRoot(root).render(<Gallery looks={LOOKS} />);
