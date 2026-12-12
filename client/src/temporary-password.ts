const passwordCharacters = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%';

export function generateTemporaryPassword() {
  const randomValues = crypto.getRandomValues(new Uint8Array(24));
  return Array.from(randomValues, (value) => passwordCharacters[value % passwordCharacters.length]).join('');
}
