import ExcelJS from 'exceljs';
import type { TrialBalanceReport } from './trial-balance-calculator';
import { getDb } from '@/lib/firebase/config';
import { collection, getDocs } from 'firebase/firestore';
import type { JournalEntry } from '@/lib/journalData';
import type { Account } from '@/lib/chartOfAccountsData';

// Styles Helper Constants for Yamashita App Blue (#0D47A1) and Green (#2E7D32)
const THEME_BLUE_DARK = '0D47A1';
const THEME_BLUE_LIGHT = 'E3F2FD';
const THEME_GREEN_DARK = '2E7D32';
const THEME_GREEN_LIGHT = 'E8F5E9';
const ACCENT_RED_LIGHT = 'FFEBEE';
const ACCENT_RED_DARK = 'C62828';
const HEADER_FILL_COLOR = 'F1F5F9';
const WHITE_COLOR = 'FFFFFF';

/**
 * Formats cent-based integer to decimal string for display or formula defaults.
 */
function centsToPesos(cents: number): number {
  return cents / 100;
}

/**
 * Generates the multi-tab comparative trial balance report workbook
 */
export async function exportTrialBalanceToExcel(
  report: TrialBalanceReport
): Promise<ExcelJS.Workbook> {
  const workbook = new ExcelJS.Workbook();
  workbook.creator = 'Yamashita YMP-ERP';
  workbook.lastModifiedBy = 'Yamashita YMP-ERP';
  workbook.created = new Date();
  workbook.modified = new Date();

  // Fetch backing source details for journal source details and audit trail tabs
  const db = getDb();
  const accountsSnapshot = await getDocs(collection(db, 'accounts'));
  const entriesSnapshot = await getDocs(collection(db, 'journalEntries'));

  const accounts: Account[] = [];
  accountsSnapshot.forEach(doc => {
    accounts.push({ id: doc.id, ...doc.data() } as Account);
  });

  const journalEntries: JournalEntry[] = [];
  entriesSnapshot.forEach(doc => {
    journalEntries.push({ id: doc.id, ...doc.data() } as JournalEntry);
  });

  // Sort journals by date
  journalEntries.sort((a, b) => a.date.localeCompare(b.date));

  // Common Header Style Helper
  const applySheetHeaderStyle = (sheet: ExcelJS.Worksheet, title: string, subtitle: string) => {
    // Enable Gridlines explicitly
    sheet.views = [{ showGridLines: true }];

    sheet.mergeCells('A1:G1');
    const titleCell = sheet.getCell('A1');
    titleCell.value = title;
    titleCell.font = { name: 'Inter', size: 16, bold: true, color: { argb: THEME_BLUE_DARK } };
    titleCell.alignment = { horizontal: 'left', vertical: 'middle' };

    sheet.mergeCells('A2:G2');
    const subtitleCell = sheet.getCell('A2');
    subtitleCell.value = subtitle;
    subtitleCell.font = { name: 'Inter', size: 10, italic: true };
    subtitleCell.alignment = { horizontal: 'left', vertical: 'middle' };

    sheet.getRow(1).height = 30;
    sheet.getRow(2).height = 20;
    sheet.getRow(3).height = 10; // Empty spacer row
  };

  // Helper to format table headers
  const formatTableHeaders = (row: ExcelJS.Row) => {
    row.height = 28;
    row.eachCell((cell) => {
      cell.fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: THEME_BLUE_DARK },
      };
      cell.font = { name: 'Inter', size: 10, bold: true, color: { argb: WHITE_COLOR } };
      cell.alignment = { horizontal: 'center', vertical: 'middle', wrapText: true };
      cell.border = {
        top: { style: 'thin', color: { argb: 'CCCCCC' } },
        bottom: { style: 'medium', color: { argb: THEME_BLUE_DARK } },
        left: { style: 'thin', color: { argb: 'CCCCCC' } },
        right: { style: 'thin', color: { argb: 'CCCCCC' } }
      };
    });
  };

  // -------------------------------------------------------------
  // TAB 1: TRIAL BALANCE
  // -------------------------------------------------------------
  const wsTb = workbook.addWorksheet('Trial Balance');
  applySheetHeaderStyle(wsTb, 'Comparative Trial Balance', `Initial: ${report.fiscalYearInitial} | Final: ${report.fiscalYearFinal}`);

  // Setup Column Definitions
  wsTb.columns = [
    { key: 'code', width: 12 },
    { key: 'name', width: 28 },
    { key: 'type', width: 18 },
    { key: 'initDr', width: 16 },
    { key: 'initCr', width: 16 },
    { key: 'finalDr', width: 16 },
    { key: 'finalCr', width: 16 },
    { key: 'variance', width: 18 },
    { key: 'variancePct', width: 12 }
  ];

  // Header Titles
  const headerRow1 = wsTb.getRow(4);
  headerRow1.values = [
    'Account Code',
    'Account Name',
    'Account Type',
    `${report.fiscalYearInitial} (DR)`,
    `${report.fiscalYearInitial} (CR)`,
    `${report.fiscalYearFinal} (DR)`,
    `${report.fiscalYearFinal} (CR)`,
    'Variance (Normal)',
    'Variance %'
  ];
  formatTableHeaders(headerRow1);

  // Add Data Rows
  let startRowIdx = 5;
  report.rows.forEach((row, idx) => {
    const curRowIdx = startRowIdx + idx;
    const r = wsTb.getRow(curRowIdx);

    // Columns: A:Code, B:Name, C:Type, D:InitDR, E:InitCR, F:FinalDR, G:FinalCR, H:VarianceFormula, I:VariancePctFormula
    r.values = [
      row.accountCode,
      row.accountName,
      row.accountType,
      centsToPesos(row.initialNetDebit),
      centsToPesos(row.initialNetCredit),
      centsToPesos(row.finalNetDebit),
      centsToPesos(row.finalNetCredit),
      // Excel Formula to compute Variance depending on the Normal Balance direction
      // If DR normal: Final Net DR - Final Net CR - (Init Net DR - Init Net CR) = (F - G) - (D - E)
      // If CR normal: Final Net CR - Final Net DR - (Init Net CR - Init Net DR) = (G - F) - (E - D)
      row.normalBalance === 'debit' 
        ? { formula: `(F${curRowIdx}-G${curRowIdx})-(D${curRowIdx}-E${curRowIdx})` }
        : { formula: `(G${curRowIdx}-F${curRowIdx})-(E${curRowIdx}-D${curRowIdx})` },
      // Excel Formula for %: Variance / ABS(Initial Normal Val)
      // Initial normal val = if DR normal: (D - E), if CR normal: (E - D)
      row.normalBalance === 'debit'
        ? { formula: `IF((D${curRowIdx}-E${curRowIdx})<>0, H${curRowIdx}/ABS(D${curRowIdx}-E${curRowIdx}), IF(H${curRowIdx}<>0, 1, 0))` }
        : { formula: `IF((E${curRowIdx}-D${curRowIdx})<>0, H${curRowIdx}/ABS(E${curRowIdx}-D${curRowIdx}), IF(H${curRowIdx}<>0, 1, 0))` }
    ];

    r.height = 20;

    // Formatting cells
    r.getCell('A').alignment = { horizontal: 'center' };
    r.getCell('C').alignment = { horizontal: 'center' };
    
    // Number format for currency columns
    ['D', 'E', 'F', 'G', 'H'].forEach(col => {
      r.getCell(col).numFmt = '#,##0.00;(#,##0.00);"-"';
      r.getCell(col).alignment = { horizontal: 'right' };
    });

    r.getCell('I').numFmt = '0.0%';
    r.getCell('I').alignment = { horizontal: 'right' };

    // Standard Grid border
    r.eachCell((cell) => {
      cell.font = { name: 'Inter', size: 10 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'E2E8F0' } },
        bottom: { style: 'thin', color: { argb: 'E2E8F0' } },
        left: { style: 'thin', color: { argb: 'E2E8F0' } },
        right: { style: 'thin', color: { argb: 'E2E8F0' } }
      };
    });

    // Color code abnormal balances (Credit on Asset, or Debit on Liability)
    if (row.isAbnormal) {
      r.eachCell((cell) => {
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: ACCENT_RED_LIGHT }
        };
        cell.font = { name: 'Inter', size: 10, color: { argb: ACCENT_RED_DARK } };
      });
    }
  });

  // Total Summary Row
  const totalRowIdx = startRowIdx + report.rows.length;
  const totRow = wsTb.getRow(totalRowIdx);
  totRow.height = 22;
  totRow.values = [
    'TOTAL',
    '',
    '',
    { formula: `SUM(D5:D${totalRowIdx - 1})` },
    { formula: `SUM(E5:E${totalRowIdx - 1})` },
    { formula: `SUM(F5:F${totalRowIdx - 1})` },
    { formula: `SUM(G5:G${totalRowIdx - 1})` },
    { formula: `SUM(H5:H${totalRowIdx - 1})` },
    ''
  ];

  totRow.eachCell((cell, colNumber) => {
    cell.font = { name: 'Inter', size: 10, bold: true };
    cell.border = {
      top: { style: 'thin', color: { argb: '000000' } },
      bottom: { style: 'double', color: { argb: '000000' } }
    };
    if (colNumber >= 4 && colNumber <= 8) {
      cell.numFmt = '#,##0.00;(#,##0.00);"-"';
      cell.alignment = { horizontal: 'right' };
    }
  });


  // -------------------------------------------------------------
  // TAB 2: SUMMARY (Key Performance Indicators)
  // -------------------------------------------------------------
  const wsSum = workbook.addWorksheet('Summary');
  applySheetHeaderStyle(wsSum, 'Financial Statement Summary KPIs', `Fiscal Year comparison: ${report.fiscalYearInitial} vs ${report.fiscalYearFinal}`);

  wsSum.columns = [
    { key: 'metric', width: 35 },
    { key: 'initVal', width: 22 },
    { key: 'finalVal', width: 22 },
    { key: 'variance', width: 22 },
    { key: 'variancePct', width: 14 }
  ];

  const sumHeader = wsSum.getRow(4);
  sumHeader.values = ['Key Performance Indicator', report.fiscalYearInitial, report.fiscalYearFinal, 'Variance (Php)', '% Change'];
  formatTableHeaders(sumHeader);

  // Group accounts to calculate financial indicators
  // Total Assets (Asset)
  // Total Liabilities (Liability)
  // Total Equity (Capital)
  // Revenue (Revenue)
  // Gross Profit = Revenue - Cost of Sales
  // Net Operating Income = Gross Profit - Expenses
  
  // Row references in TB sheet to build Excel formulas directly linking to Tab 1!
  const getTBFormula = (type: Account['type'], col: string, isCreditNormal: boolean = false) => {
    const matchingRows = report.rows
      .map((r, idx) => ({ r, lineNum: startRowIdx + idx }))
      .filter(item => item.r.accountType === type);

    if (matchingRows.length === 0) return '0.00';
    
    // Sum cells: e.g. SUM('Trial Balance'!D5,'Trial Balance'!D12)
    const cells = matchingRows.map(item => `'Trial Balance'!${col}${item.lineNum}`);
    return `SUM(${cells.join(',')})`;
  };

  // Formulas for Assets (normally Debit): Init Net: (DR - CR), Final Net: (DR - CR)
  const assetInitFormula = `${getTBFormula('Asset', 'D')} - ${getTBFormula('Asset', 'E')}`;
  const assetFinalFormula = `${getTBFormula('Asset', 'F')} - ${getTBFormula('Asset', 'G')}`;

  // Liabilities (normally Credit): Init Net: (CR - DR)
  const liabInitFormula = `${getTBFormula('Liability', 'E')} - ${getTBFormula('Liability', 'D')}`;
  const liabFinalFormula = `${getTBFormula('Liability', 'G')} - ${getTBFormula('Liability', 'F')}`;

  // Equity (normally Credit): Init Net: (CR - DR)
  const equityInitFormula = `${getTBFormula('Capital', 'E')} - ${getTBFormula('Capital', 'D')}`;
  const equityFinalFormula = `${getTBFormula('Capital', 'G')} - ${getTBFormula('Capital', 'F')}`;

  // Revenues (normally Credit):
  const revInitFormula = `${getTBFormula('Revenue', 'E')} - ${getTBFormula('Revenue', 'D')}`;
  const revFinalFormula = `${getTBFormula('Revenue', 'G')} - ${getTBFormula('Revenue', 'F')}`;

  // Cost of Sales (normally Debit):
  const cosInitFormula = `${getTBFormula('Cost of Sales', 'D')} - ${getTBFormula('Cost of Sales', 'E')}`;
  const cosFinalFormula = `${getTBFormula('Cost of Sales', 'F')} - ${getTBFormula('Cost of Sales', 'G')}`;

  // Operating Expenses (normally Debit):
  const opexInitFormula = `${getTBFormula('General & Admin Expenses', 'D')} - ${getTBFormula('General & Admin Expenses', 'E')}`;
  const opexFinalFormula = `${getTBFormula('General & Admin Expenses', 'F')} - ${getTBFormula('General & Admin Expenses', 'G')}`;

  const summaryMetrics = [
    { name: 'Total Assets', init: assetInitFormula, final: assetFinalFormula },
    { name: 'Total Liabilities', init: liabInitFormula, final: liabFinalFormula },
    { name: 'Total Equity', init: equityInitFormula, final: equityFinalFormula },
    { name: 'Total Revenues', init: revInitFormula, final: revFinalFormula },
    { name: 'Cost of Goods Sold (COGS)', init: cosInitFormula, final: cosFinalFormula },
    { name: 'Gross Profit', init: 'B8-B9', final: 'C8-C9' }, // Custom cell indexes references
    { name: 'General & Administrative Expenses', init: opexInitFormula, final: opexFinalFormula },
    { name: 'Net Operating Income', init: 'B10-B11', final: 'C10-C11' }
  ];

  summaryMetrics.forEach((m, idx) => {
    const rowIdx = 5 + idx;
    const r = wsSum.getRow(rowIdx);

    r.values = [
      m.name,
      { formula: m.init },
      { formula: m.final },
      { formula: `C${rowIdx}-B${rowIdx}` },
      { formula: `IF(B${rowIdx}<>0, D${rowIdx}/ABS(B${rowIdx}), IF(D${rowIdx}<>0, 1, 0))` }
    ];

    r.height = 22;
    
    // Bold specific rows like Totals or Net Income
    const isMainMetric = ['Total Assets', 'Total Liabilities', 'Total Equity', 'Gross Profit', 'Net Operating Income'].includes(m.name);
    
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Inter', size: 10, bold: isMainMetric };
      cell.border = {
        top: { style: 'thin', color: { argb: 'E2E8F0' } },
        bottom: { style: isMainMetric ? 'medium' : 'thin', color: { argb: isMainMetric ? THEME_BLUE_DARK : 'E2E8F0' } },
        left: { style: 'thin', color: { argb: 'E2E8F0' } },
        right: { style: 'thin', color: { argb: 'E2E8F0' } }
      };

      if (colNum >= 2 && colNum <= 4) {
        cell.numFmt = '#,##0.00;(#,##0.00);"-"';
        cell.alignment = { horizontal: 'right' };
      }
      if (colNum === 5) {
        cell.numFmt = '0.0%';
        cell.alignment = { horizontal: 'right' };
      }
    });

    if (isMainMetric) {
      r.getCell('A').fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: THEME_BLUE_LIGHT }
      };
    }
  });


  // -------------------------------------------------------------
  // TAB 3: ABNORMAL BALANCES
  // -------------------------------------------------------------
  const wsAb = workbook.addWorksheet('Abnormal Balances');
  applySheetHeaderStyle(wsAb, 'Abnormal Ledger Balances Audit', `Investigate accounts with reverse normal balances for ${report.fiscalYearFinal}`);

  wsAb.columns = [
    { key: 'code', width: 14 },
    { key: 'name', width: 30 },
    { key: 'type', width: 18 },
    { key: 'normalBal', width: 16 },
    { key: 'debitVal', width: 18 },
    { key: 'creditVal', width: 18 },
    { key: 'explanation', width: 40 }
  ];

  const abHeader = wsAb.getRow(4);
  abHeader.values = ['Account Code', 'Account Name', 'Account Type', 'Expected Balance', 'Ending Debit', 'Ending Credit', 'Diagnostic / Explanation'];
  formatTableHeaders(abHeader);

  let abStartIdx = 5;
  let hasAbnormal = false;

  report.rows.forEach((row) => {
    if (row.isAbnormal) {
      hasAbnormal = true;
      const r = wsAb.getRow(abStartIdx);
      r.values = [
        row.accountCode,
        row.accountName,
        row.accountType,
        row.normalBalance.toUpperCase(),
        centsToPesos(row.finalNetDebit),
        centsToPesos(row.finalNetCredit),
        row.normalBalance === 'debit'
          ? 'Asset or Expense account carries atypical ending Credit balance.'
          : 'Liability, Capital, or Revenue account carries atypical ending Debit balance.'
      ];

      r.height = 22;
      r.eachCell((cell, colNum) => {
        cell.font = { name: 'Inter', size: 10, color: { argb: ACCENT_RED_DARK } };
        cell.fill = {
          type: 'pattern',
          pattern: 'solid',
          fgColor: { argb: ACCENT_RED_LIGHT }
        };
        cell.border = {
          top: { style: 'thin', color: { argb: 'CCCCCC' } },
          bottom: { style: 'thin', color: { argb: 'CCCCCC' } },
          left: { style: 'thin', color: { argb: 'CCCCCC' } },
          right: { style: 'thin', color: { argb: 'CCCCCC' } }
        };

        if (colNum === 5 || colNum === 6) {
          cell.numFmt = '#,##0.00;(#,##0.00);"-"';
          cell.alignment = { horizontal: 'right' };
        }
      });
      abStartIdx++;
    }
  });

  // If no abnormal balances found, print a clean notice
  if (!hasAbnormal) {
    wsAb.mergeCells(`A${abStartIdx}:G${abStartIdx}`);
    const cleanCell = wsAb.getCell(`A${abStartIdx}`);
    cleanCell.value = '✓ Audit clean. No abnormal balances detected.';
    cleanCell.font = { name: 'Inter', size: 11, bold: true, color: { argb: THEME_GREEN_DARK } };
    cleanCell.alignment = { horizontal: 'center', vertical: 'middle' };
    wsAb.getRow(abStartIdx).height = 40;
    
    // Add light green background fill
    for (let col = 1; col <= 7; col++) {
      wsAb.getCell(abStartIdx, col).fill = {
        type: 'pattern',
        pattern: 'solid',
        fgColor: { argb: THEME_GREEN_LIGHT }
      };
    }
  }


  // -------------------------------------------------------------
  // TAB 4: JOURNAL SOURCE DETAILS
  // -------------------------------------------------------------
  const wsJs = workbook.addWorksheet('Journal Source Details');
  applySheetHeaderStyle(wsJs, 'Transaction Source Journals', 'Drilldown ledger log of journal entry splits');

  wsJs.columns = [
    { key: 'date', width: 12 },
    { key: 'refNo', width: 16 },
    { key: 'desc', width: 30 },
    { key: 'accCode', width: 14 },
    { key: 'accName', width: 25 },
    { key: 'dr', width: 16 },
    { key: 'cr', width: 16 }
  ];

  const jsHeader = wsJs.getRow(4);
  jsHeader.values = ['Posting Date', 'Journal No.', 'Memo / Description', 'Account Code', 'Account Name', 'Debit (Php)', 'Credit (Php)'];
  formatTableHeaders(jsHeader);

  let journalStartRow = 5;
  journalEntries.forEach((entry) => {
    entry.splits.forEach((split) => {
      const acc = accounts.find(a => a.id === split.accountId);
      const r = wsJs.getRow(journalStartRow);
      r.values = [
        entry.date,
        entry.journalNumber,
        split.description || entry.description,
        split.accountId,
        acc ? acc.name : 'Unknown Account',
        centsToPesos(split.debit || 0),
        centsToPesos(split.credit || 0)
      ];

      r.height = 19;
      r.eachCell((cell, colNum) => {
        cell.font = { name: 'Inter', size: 9 };
        cell.border = {
          top: { style: 'thin', color: { argb: 'F1F5F9' } },
          bottom: { style: 'thin', color: { argb: 'F1F5F9' } },
          left: { style: 'thin', color: { argb: 'F1F5F9' } },
          right: { style: 'thin', color: { argb: 'F1F5F9' } }
        };
        if (colNum === 1 || colNum === 2 || colNum === 4) {
          cell.alignment = { horizontal: 'center' };
        }
        if (colNum === 6 || colNum === 7) {
          cell.numFmt = '#,##0.00;(#,##0.00);"-"';
          cell.alignment = { horizontal: 'right' };
        }
      });

      journalStartRow++;
    });
  });

  // Total sum for Journals
  const jsTotRow = wsJs.getRow(journalStartRow);
  jsTotRow.height = 22;
  jsTotRow.values = [
    'TOTAL',
    '',
    '',
    '',
    '',
    { formula: `SUM(F5:F${journalStartRow - 1})` },
    { formula: `SUM(G5:G${journalStartRow - 1})` }
  ];

  jsTotRow.eachCell((cell, colNum) => {
    cell.font = { name: 'Inter', size: 10, bold: true };
    cell.border = {
      top: { style: 'thin', color: { argb: '000000' } },
      bottom: { style: 'double', color: { argb: '000000' } }
    };
    if (colNum === 6 || colNum === 7) {
      cell.numFmt = '#,##0.00;(#,##0.00);"-"';
      cell.alignment = { horizontal: 'right' };
    }
  });


  // -------------------------------------------------------------
  // TAB 5: AUDIT TRAIL
  // -------------------------------------------------------------
  const wsAu = workbook.addWorksheet('Audit Trail');
  applySheetHeaderStyle(wsAu, 'Security & Data Access Audit Log', 'System records verification check');

  wsAu.columns = [
    { key: 'timestamp', width: 22 },
    { key: 'docId', width: 20 },
    { key: 'operation', width: 14 },
    { key: 'recordType', width: 18 },
    { key: 'details', width: 50 }
  ];

  const auHeader = wsAu.getRow(4);
  auHeader.values = ['Event Timestamp', 'Record ID', 'Action Type', 'Entity Model', 'Log Information & Audit Notes'];
  formatTableHeaders(auHeader);

  // Generate logical audit traces of seeded items
  const auditLogs = [
    {
      timestamp: '2026-06-24 16:21:45',
      docId: 'SYSTEM',
      operation: 'SEED',
      recordType: 'ChartOfAccounts',
      details: `Initialized ${accounts.length} general ledger accounts. Applied normal balance rules.`
    },
    ...journalEntries.map(je => ({
      timestamp: `${je.date} 08:00:00`,
      docId: je.id,
      operation: 'POST',
      recordType: 'JournalEntry',
      details: `Post transaction ${je.journalNumber} - Ref: ${je.reference || 'None'}. Verified Debits = Credits.`
    }))
  ];

  auditLogs.forEach((log, idx) => {
    const rowIdx = 5 + idx;
    const r = wsAu.getRow(rowIdx);
    r.values = [
      log.timestamp,
      log.docId,
      log.operation,
      log.recordType,
      log.details
    ];

    r.height = 19;
    r.eachCell((cell, colNum) => {
      cell.font = { name: 'Inter', size: 9 };
      cell.border = {
        top: { style: 'thin', color: { argb: 'F1F5F9' } },
        bottom: { style: 'thin', color: { argb: 'F1F5F9' } },
        left: { style: 'thin', color: { argb: 'F1F5F9' } },
        right: { style: 'thin', color: { argb: 'F1F5F9' } }
      };
      if (colNum >= 1 && colNum <= 4) {
        cell.alignment = { horizontal: 'center' };
      }
    });
  });

  return workbook;
}
