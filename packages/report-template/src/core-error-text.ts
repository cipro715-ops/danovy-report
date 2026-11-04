import {
  BalanceMismatchError,
  DuplicateIdError,
  InsufficientHoldingsError,
  InvalidDateError,
  InvalidRowError,
  isCoreError,
  NonZeroStartError,
  TradeLegsError,
  UnknownFormatError,
  UnknownTypeError,
  MissingFxRateError,
  UnsupportedFeeError,
  type ImportWarning,
} from '@danovy-report/core';
import { formatQuantity } from './format.js';

/** Czech explanation of a core failure. The English `error.message` is not shown. */
export function describeCoreError(error: unknown): string {
  if (error instanceof UnknownFormatError) {
    const parts = ['Soubor nemá hlavičku známého exportu Pluso.'];
    if (error.missingColumns.length > 0) {
      parts.push(`Chybí sloupce: ${error.missingColumns.join(', ')}.`);
    }
    if (error.extraColumns.length > 0) {
      parts.push(`Přebývají sloupce: ${error.extraColumns.join(', ')}.`);
    }
    if (error.orderMismatch) {
      parts.push('Sloupce jsou ve špatném pořadí.');
    }
    return parts.join(' ');
  }
  if (error instanceof InvalidDateError) {
    const where = error.rowNumber === null ? '' : ` na řádku ${error.rowNumber}`;
    return `Datum „${error.value}“${where} není ve tvaru s časovou zónou.`;
  }
  if (error instanceof UnknownTypeError) {
    return `Řádek ${error.rowNumber}: neznámý typ transakce „${error.type}“.`;
  }
  if (error instanceof DuplicateIdError) {
    return `Identifikátor „${error.id}“ je v souboru dvakrát (řádky ${error.firstRowNumber} a ${error.rowNumber}).`;
  }
  if (error instanceof BalanceMismatchError) {
    return `Na řádku ${error.rowNumber} nesedí zůstatek měny ${error.currency}. Export zřejmě není souvislá historie.`;
  }
  if (error instanceof NonZeroStartError) {
    return `Historie měny ${error.currency} nezačíná nulovým zůstatkem (řádek ${error.rowNumber}). Export zřejmě není celá historie účtu.`;
  }
  if (error instanceof TradeLegsError) {
    return `Obchod ${error.sourceOperationId} nemá obě strany (korunu a kryptoměnu).`;
  }
  if (error instanceof InsufficientHoldingsError) {
    const requested = formatQuantity(error.requested, error.requested.decimalPlaces());
    const available = formatQuantity(error.available, error.available.decimalPlaces());
    return `Prodej ${error.saleOperationId} chce prodat ${requested} ${error.asset}, ale z otevřených nákupů zbývá jen ${available}. Report se nesestavil, aby nevznikla nulová pořizovací cena.`;
  }
  if (error instanceof MissingFxRateError) {
    return `Pro ${error.currency} v roce ${error.year} není nastavený jednotný kurz. Kurz se nedoplňuje.`;
  }
  if (error instanceof UnsupportedFeeError) {
    return `Poplatek obchodu ${error.sourceOperationId} nejde v tomto režimu započítat.`;
  }
  if (error instanceof InvalidRowError) {
    return `Řádek ${error.rowNumber} nejde načíst.`;
  }
  if (isCoreError(error)) {
    return 'Soubor se nepodařilo zpracovat. Zkontrolujte, že jde o celý export Pluso.';
  }
  return 'Soubor se nepodařilo zpracovat.';
}

/** Czech text for a non-fatal import warning. The report is still calculated. */
export function describeImportWarning(warning: ImportWarning): string {
  if (warning.code === 'settlement-date-missing') {
    return `Obchod ${warning.sourceOperationId} nemá datum vypořádání. Časový test použil datum obchodu.`;
  }
  if (warning.code === 'fx-rate-missing') {
    return `Pro ${warning.currency} v roce ${warning.year} není nastavený jednotný kurz. Kurz se nedoplňuje.`;
  }
  return `Jednotný kurz pro ${warning.currency} v roce ${warning.year} je jen zástupná hodnota (${warning.message}).`;
}
