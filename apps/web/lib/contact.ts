/** How to reach the person who built this. Both are already public on the portfolio. */
export const PORTFOLIO = 'https://yehiasalem03.github.io/';

const WHATSAPP = '201154879501';

export const whatsappLink = (message: string) =>
  `https://wa.me/${WHATSAPP}?text=${encodeURIComponent(message)}`;
