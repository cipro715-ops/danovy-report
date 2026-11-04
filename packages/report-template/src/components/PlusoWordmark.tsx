import { useId, useState } from 'react';

/**
 * Light-background Pluso wordmark.
 * The vectors match `assets/pluso-logo-wordmark.svg`: shapes only, no font.
 * SVG gradient ids are global in the document. Each instance therefore gets its
 * own ids, so a second render on the same page (preview beside print, or
 * another report) does not steal the fill and blank the mark.
 */
const WORDMARK_SVG =
  '<svg xmlns="http://www.w3.org/2000/svg" width="86" height="20" viewBox="0 0 86 20" fill="none"><title>Pluso</title><defs><linearGradient id="g1" gradientUnits="userSpaceOnUse" x1="0" y1="0.5" x2="1" y2="0.5" gradientTransform="matrix(-2.2709 13.07 -13.0321 -2.2775 14.8518 1.8038)"><stop offset="0" stop-color="#0000ff"/><stop offset="0.05" stop-color="#0108fd"/><stop offset="0.37" stop-color="#0d3ff2"/><stop offset="0.65" stop-color="#1666eb"/><stop offset="0.87" stop-color="#1c7fe6"/><stop offset="1" stop-color="#1e88e5"/></linearGradient><linearGradient id="g2" gradientUnits="userSpaceOnUse" x1="0" y1="0.5" x2="1" y2="0.5" gradientTransform="matrix(-1.5795 -4.5551 4.5419 -1.5841 0.6485 6.3235)"><stop offset="0" stop-color="#1e88e5"/><stop offset="0.13" stop-color="#1c7fe6"/><stop offset="0.35" stop-color="#1666eb"/><stop offset="0.63" stop-color="#0d3ff2"/><stop offset="0.95" stop-color="#0108fd"/><stop offset="1" stop-color="#0000ff"/></linearGradient></defs><g><g transform="matrix(1 0 0 1 0.8369 0.615)"><g transform="matrix(1 0 0 1 3.0243 0)"><path d="M0 12.3875C0.4138 12.2 1.2613 11.725 1.5181 10.43C1.8347 8.83 3.0586 2.6275 3.3852 0.965C3.5422 0.175 4.0457 -0.1725 4.9057 0.0825C7.5605 0.8725 12.5211 3.4925 13.6254 6.0375C14.1763 8.6025 5.4641 9.8475 0 12.3875Z" fill="url(#g1)"/></g><g transform="matrix(1 0 0 1 0.4775 13.4525)"><path d="M0.064 3.4275C1.111 4.8 2.5742 5.305 2.5742 5.305C2.7986 5.3625 2.988 5.265 3.0379 5.0075C3.3021 3.66 3.5015 2.66 3.6486 1.9125C3.8405 0.9425 4.3466 0.41 5.0894 0C3.8929 0.535 1.1932 1.6175 0.2585 2.6175C-0.1279 3.03 0.0216 3.3725 0.064 3.4275Z" fill="url(#g2)"/></g><g transform="matrix(1 0 0 1 0 6.035)"><path d="M16.6472 0C18.1977 4.0975 -0.5652 8.415 0.5415 10.845C-3.5964 4.9425 17.3602 3.8325 16.6472 0.0025L16.6472 0Z" fill="#000055"/></g></g><g transform="matrix(1 0 0 1 56.3254 7.97)"><path d="M13.8556 2.1775C14.1074 0.895 13.1676 0 11.7592 0L3.8522 0C2.4438 0 1.0952 1.0425 0.8435 2.325C0.6066 3.5325 1.4243 4.495 2.708 4.6775L11.3828 6.23C11.5872 6.2675 11.5623 6.57 11.3529 6.57L0.0408 6.57C-0.211 7.8525 0.7288 8.7475 2.1372 8.7475L10.3882 8.7475C11.7966 8.7475 13.1452 7.705 13.397 6.4225C13.6338 5.215 12.8236 4.295 11.5324 4.07L2.8526 2.5175C2.6482 2.48 2.6731 2.1775 2.8825 2.1775L13.8581 2.1775L13.8556 2.1775Z" fill="#000055"/></g><g transform="matrix(1 0 0 1 71.2051 7.97)"><path d="M10.0536 0L5.27 0C2.6925 0 0.4391 1.94 0.0552 4.3975C-0.3287 6.855 1.3265 8.75 3.904 8.75L8.6876 8.75C11.2651 8.75 13.5185 6.81 13.9024 4.3525C14.2863 1.895 12.6311 0 10.0536 0ZM8.8322 6.445L4.2555 6.445C3.1886 6.445 2.5105 5.555 2.7523 4.3975C2.9941 3.24 4.0585 2.3025 5.1254 2.3025L9.7021 2.3025C10.769 2.3025 11.4471 3.1925 11.2053 4.35C10.9635 5.5075 9.8991 6.445 8.8322 6.445Z" fill="#000055"/></g><g transform="matrix(1 0 0 1 41.7158 7.97)"><path d="M14.3885 0L11.6889 0L10.8214 4.3975C10.5596 5.5325 9.5127 6.445 8.4607 6.445L4.258 6.445C3.1911 6.445 2.513 5.555 2.7548 4.3975L3.6223 0L0.9227 0L0.0552 4.3975C-0.3287 6.855 1.3265 8.75 3.904 8.75L8.3137 8.75C10.8762 8.75 13.1147 6.8325 13.5185 4.3975L14.386 0L14.3885 0Z" fill="#000055"/></g><g transform="matrix(1 0 0 1 20.5054 7.97)"><path d="M11.3794 0L6.5958 0C4.0183 0 1.7649 1.94 1.381 4.3975L0 11.4L2.6997 11.4L3.3378 8.1625C3.8064 8.54 4.467 8.75 5.3544 8.75L10.0134 8.75C12.5909 8.75 14.8443 6.81 15.2282 4.3525C15.6121 1.895 13.9569 0 11.3794 0ZM12.5311 4.35C12.2893 5.5075 11.2249 6.445 10.158 6.445L5.5813 6.445C4.5144 6.445 3.8363 5.555 4.0781 4.3975C4.3199 3.24 5.3843 2.3025 6.4512 2.3025L11.0279 2.3025C12.0948 2.3025 12.7729 3.1925 12.5311 4.35Z" fill="#000055"/></g><g transform="matrix(1 0 0 1 36.3469 5.3175)"><path d="M0 11.4025L2.6997 11.4025L4.9506 0L2.2535 0L0 11.4025Z" fill="#000055"/></g></g></svg>';

let nextWordmarkSerial = 0;

function takeWordmarkSerial(): string {
  nextWordmarkSerial += 1;
  return nextWordmarkSerial.toString(36);
}

export function PlusoWordmark() {
  const reactId = useId().replace(/[^A-Za-z0-9_-]/g, '');
  const [serial] = useState(takeWordmarkSerial);
  const g1 = `pluso-${reactId}-${serial}-g1`;
  const g2 = `pluso-${reactId}-${serial}-g2`;
  const svg = WORDMARK_SVG.replaceAll('id="g1"', `id="${g1}"`)
    .replaceAll('url(#g1)', `url(#${g1})`)
    .replaceAll('id="g2"', `id="${g2}"`)
    .replaceAll('url(#g2)', `url(#${g2})`)
    .replace('<svg ', '<svg class="pluso-wordmark" role="img" focusable="false" ');

  return <span className="pluso-wordmark-slot" dangerouslySetInnerHTML={{ __html: svg }} />;
}
