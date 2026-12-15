import 'dotenv/config';
import express from 'express';
import { mountRuntime } from './src/runtime.js';

// Vercel's Express entry point. Local development still uses src/server.js.
export default mountRuntime(express());
