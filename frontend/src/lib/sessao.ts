/** Troca o token deste aparelho: ao mudar a senha, o servidor encerra as sessões antigas e devolve um novo. */
export function guardarToken(token: string) {
  localStorage.setItem("mt_token", token);
  document.cookie = `mt_tok=${encodeURIComponent(token)}; path=/; SameSite=Strict${location.protocol === "https:" ? "; Secure" : ""}`;
}
