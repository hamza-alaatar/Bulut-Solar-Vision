import { z } from 'zod';

// Zod's faster mode compiles code with `new Function`, which our Content
// Security Policy blocks. At 20 small packets per second it is not needed.
z.config({ jitless: true });

export { z };
