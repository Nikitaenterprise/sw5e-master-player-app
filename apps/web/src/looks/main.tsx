// Entry of the look gallery page, looks.html (F-189), with generation 2 bred from the
// owner's ticks (F-215).
import { createRoot } from 'react-dom/client';
import { Gallery } from './Gallery.js';
import { GENERATION_2, GENERATION_SEED } from './evolve/generation.js';
import { LOOKS } from './variants/index.js';
import './gallery.css';

const root = document.getElementById('root');
if (root === null) throw new Error('немає #root у looks.html');
createRoot(root).render(<Gallery looks={LOOKS} offspring={GENERATION_2} seed={GENERATION_SEED} />);
