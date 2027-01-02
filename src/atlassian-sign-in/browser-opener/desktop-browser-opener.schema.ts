import { z } from "zod";

export const DesktopBrowserOpenerPropsSchema = z.object({
  env: z.record(z.string(), z.string().optional()).describe("Says whether there is a desktop, and where programs are"),
  platform: z.custom<NodeJS.Platform>((value) => typeof value === "string"),
  openPath: z.string().min(1).default("/usr/bin/open").describe("The macOS program that opens an address"),
});

export type DesktopBrowserOpenerProps = z.input<typeof DesktopBrowserOpenerPropsSchema>;
