export async function register() {
  if (process.env.NEXT_RUNTIME === "nodejs") {
    const { validateEnvironment } = await import("./server/config.mjs");
    validateEnvironment(process.env);
  }
}
