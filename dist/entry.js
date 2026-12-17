import {mountLineHandoff} from './line-browser.js?v=2.5.2';

// LINE must hand off before importing the game or initializing Firebase Auth.
if (!mountLineHandoff()) await import('./app.js?v=2.5.2');
