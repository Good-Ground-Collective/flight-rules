import { z } from 'zod';
/** The host, owner and repository name a git remote URL points at, lowercased; SSH, HTTPS and scp-style URLs all parse. */
export declare const GitRemoteUrlSchema: z.ZodPipe<z.ZodString, z.ZodTransform<{
    host: string;
    owner: string;
    name: string;
}, string>>;
export type GitRemoteUrl = z.output<typeof GitRemoteUrlSchema>;
