import "server-only";

/**
 * Платёжный провайдер (агрегатор КР: карты Элкарт/Visa/Mastercard, кошельки, QR).
 * Провайдер ещё не выбран — пока работает «тестовая оплата» (только в разработке):
 * своя страница вместо банковской, деньги не списываются. Настоящий провайдер подключается здесь:
 * checkoutUrl — адрес его страницы оплаты, а результат приходит вебхуком с подписью → applyPaymentEvent.
 */
export type PaymentProvider = {
  name: string;
  checkoutUrl: (paymentId: string, lang: string) => string;
};

export function activeProvider(): PaymentProvider | null {
  const name = process.env.PAYMENT_PROVIDER?.trim() || (testPaymentsAllowed() ? "test" : "");
  if (name === "test" && testPaymentsAllowed()) return { name: "test", checkoutUrl: (id, lang) => `/${lang}/pay/test/${id}` };
  return null;
}

/** Тестовая оплата — никогда на боевом сайте. */
export function testPaymentsAllowed() {
  return process.env.NODE_ENV !== "production";
}
