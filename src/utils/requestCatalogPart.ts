/** Load a single catalogue independently so an unavailable source cannot block the rest. */
export async function requestCatalogPart<T>(url: string, apply: (data: T) => void): Promise<void> {
  try {
    const response = await fetch(url);
    if (response.ok) apply(await response.json() as T);
  } catch {
    // Other catalogue requests can still populate the page.
  }
}
