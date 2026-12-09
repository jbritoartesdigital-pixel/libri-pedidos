import {financeUtcBoundary} from './finance-date-range.js';
import {getV3SupplementFinance,getV3RefundFinance,combineV3FinanceSummary} from './v3-finance-report.js';
import { isV2LegacyImport } from './v2-legacy-order-marker.js';
import { reconcileV2LegacyPixStatus } from './v2-legacy-payment-reconcile.js';

const SAO_PAULO =
  'America/Sao_Paulo';

const DAY_MS =
  24
  * 60
  * 60
  * 1000;

function cleanText(
  value,
  maxLength = 120,
) {
  return String(
    value
    ?? '',
  )
    .trim()
    .slice(
      0,
      maxLength,
    );
}

function isIsoDay(
  value,
) {
  return /^\d{4}-\d{2}-\d{2}$/
    .test(
      String(
        value
        || '',
      ),
    );
}

function dateKeyInSaoPaulo(
  date = new Date(),
) {
  const parts =
    new Intl
      .DateTimeFormat(
        'en-US',
        {
          timeZone:
            SAO_PAULO,

          year:
            'numeric',

          month:
            '2-digit',

          day:
            '2-digit',
        },
      )
      .formatToParts(
        date,
      );

  const map =
    Object.fromEntries(
      parts.map(
        (part) => [
          part.type,
          part.value,
        ],
      ),
    );

  return `${
    map.year
  }-${
    map.month
  }-${
    map.day
  }`;
}

function addDays(
  day,
  amount,
) {
  if (
    !isIsoDay(
      day,
    )
  ) {
    throw new Error(
      'Data inválida.',
    );
  }

  const date =
    new Date(
      `${
        day
      }T12:00:00Z`,
    );

  return new Date(
    date.getTime()
    + amount
    * DAY_MS,
  )
    .toISOString()
    .slice(
      0,
      10,
    );
}

function monthStart(
  day,
) {
  return `${
    day.slice(
      0,
      7,
    )
  }-01`;
}

function previousMonthStart(
  day,
) {
  const date =
    new Date(
      `${
        monthStart(
          day,
        )
      }T12:00:00Z`,
    );

  date.setUTCMonth(
    date.getUTCMonth()
    - 1,
  );

  return date
    .toISOString()
    .slice(
      0,
      10,
    );
}

function nextMonthStart(
  day,
) {
  const date =
    new Date(
      `${
        monthStart(
          day,
        )
      }T12:00:00Z`,
    );

  date.setUTCMonth(
    date.getUTCMonth()
    + 1,
  );

  return date
    .toISOString()
    .slice(
      0,
      10,
    );
}

function resolveFinanceRange(
  {
    preset =
      'this_month',

    start = '',
    end = '',
  } = {},
) {
  const today =
    dateKeyInSaoPaulo();

  if (
    preset
    === 'previous_month'
  ) {
    const rangeStart =
      previousMonthStart(
        today,
      );

    return {
      preset,

      start:
        rangeStart,

      end:
        addDays(
          monthStart(
            today,
          ),
          -1,
        ),

      endExclusive:
        monthStart(
          today,
        ),
    };
  }

  if (
    preset
    === 'year'
  ) {
    const year =
      today.slice(
        0,
        4,
      );

    return {
      preset,

      start:
        `${
          year
        }-01-01`,

      end:
        `${
          year
        }-12-31`,

      endExclusive:
        `${
          Number(
            year,
          )
          + 1
        }-01-01`,
    };
  }

  if (
    preset
    === 'custom'
  ) {
    if (
      !isIsoDay(
        start,
      )
      || !isIsoDay(
        end,
      )
      || start > end
    ) {
      throw new Error(
        'Período financeiro inválido.',
      );
    }

    return {
      preset,

      start,

      end,

      endExclusive:
        addDays(
          end,
          1,
        ),
    };
  }

  const startOfMonth =
    monthStart(
      today,
    );

  return {
    preset:
      'this_month',

    start:
      startOfMonth,

    end:
      addDays(
        nextMonthStart(
          today,
        ),
        -1,
      ),

    endExclusive:
      nextMonthStart(
        today,
      ),
  };
}

function numberValue(
  value,
) {
  return Number(
    value
    || 0,
  );
}

// Only finance read paths can treat a proven, refunded V3 receipt as a
// historical inflow. Never reuse this predicate to authorize production.
function historicalReceipt(alias='p'){
 return `(${alias}.status='approved' OR (${alias}.status='refunded' AND ${alias}.payment_type!='refund' AND EXISTS (SELECT 1 FROM v3_cancellation_charges cc WHERE cc.order_id=${alias}.order_id AND cc.charge_key='original:'||${alias}.id AND cc.status='refunded' AND cc.refund_confirmed_at IS NOT NULL)))`;
}

async function summaryForRange(
  db,
  range,
) {
  const sales =
    await db
      .prepare(
        `
          WITH first_sales AS (
            SELECT
              p.order_id,
              MIN(p.paid_at) AS sale_at
            FROM v2_payments p
            WHERE
              ${historicalReceipt('p')}
              AND p.payment_type != 'refund'
              AND p.paid_at IS NOT NULL
            GROUP BY p.order_id
          )
          SELECT
            COUNT(*) AS sales_count,

            COALESCE(
              SUM(pr.total_cents),
              0
            ) AS sales_cents,

            COALESCE(
              SUM(pr.combo_discount_cents),
              0
            ) AS combo_discount_cents,

            COALESCE(
              SUM(pr.coupon_discount_cents),
              0
            ) AS coupon_discount_cents,

            COALESCE(
              SUM(CASE WHEN json_valid(pr.pricing_snapshot_json)
                THEN COALESCE(CAST(json_extract(pr.pricing_snapshot_json,
                  '$.adminNegotiatedDiscountCents') AS INTEGER), 0)
                ELSE 0 END),
              0
            ) AS negotiated_discount_cents,
            COALESCE(SUM(CASE WHEN json_valid(pr.pricing_snapshot_json)
              THEN COALESCE(CAST(json_extract(pr.pricing_snapshot_json,
                '$.adminEdit.manualDiscountCents') AS INTEGER),0)
              ELSE 0 END),0) AS manual_discount_cents,

            COALESCE(
              SUM(pr.urgency_amount_cents),
              0
            ) AS urgency_amount_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN pr.payment_method = 'pix'
                    AND NOT EXISTS(SELECT 1 FROM v3_paid_cancellations cc WHERE cc.order_id=o.id)
                    AND o.status NOT IN (
                      'cancelled',
                      'finalized'
                    )
                  THEN MAX(
                    0,
                    pr.total_cents
                    - COALESCE(
                      (
                        SELECT SUM(pay.amount_cents)
                        FROM v2_payments pay
                        WHERE
                          pay.order_id = o.id
                          AND pay.status = 'approved'
                          AND pay.payment_type != 'refund'
                      ),
                      0
                    )
                    + COALESCE(
                      (
                        SELECT SUM(ref.amount_cents)
                        FROM v2_payments ref
                        WHERE
                          ref.order_id = o.id
                          AND ref.status = 'approved'
                          AND ref.payment_type = 'refund'
                      ),
                      0
                    )
                  )
                  ELSE 0
                END
              ),
              0
            ) AS receivable_cents
          FROM first_sales s
          INNER JOIN v2_orders o
            ON o.id = s.order_id
          INNER JOIN v2_order_pricing pr
            ON pr.order_id = o.id
          WHERE
            julianday(s.sale_at) >= julianday(?)
            AND julianday(s.sale_at) < julianday(?)
        `,
      )
      .bind(
        financeUtcBoundary(range.start),
        financeUtcBoundary(range.endExclusive),
      )
      .first();

  const cash =
    await db
      .prepare(
        `
          SELECT
            COALESCE(
              SUM(
                CASE
                  WHEN payment_type != 'refund'
                    THEN amount_cents
                  ELSE 0
                END
              ),
              0
            ) AS cash_in_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN payment_type = 'refund'
                    THEN amount_cents
                  ELSE 0
                END
              ),
              0
            ) AS refunds_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN
                    provider = 'mercado_pago'
                    AND payment_type != 'refund'
                    AND net_cents IS NOT NULL
                    THEN amount_cents - net_cents
                  ELSE 0
                END
              ),
              0
            ) AS mercado_pago_fee_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN
                    provider = 'mercado_pago'
                    AND payment_type != 'refund'
                    AND net_cents IS NULL
                    THEN 1
                  ELSE 0
                END
              ),
              0
            ) AS mercado_pago_fee_pending_count,

            COALESCE(
              SUM(
                CASE
                  WHEN
                    payment_type != 'refund'
                    AND net_cents IS NOT NULL
                    THEN net_cents
                  WHEN
                    payment_type != 'refund'
                    AND provider != 'mercado_pago'
                    THEN amount_cents - fee_cents
                  ELSE 0
                END
              ),
              0
            ) AS net_cash_before_refunds_cents
          FROM v2_payments p
          WHERE
            ${historicalReceipt('p')}
            AND julianday(paid_at) >= julianday(?)
            AND julianday(paid_at) < julianday(?)
        `,
      )
      .bind(
        financeUtcBoundary(range.start),
        financeUtcBoundary(range.endExclusive),
      )
      .first();

  const globalOpen =
    await db
      .prepare(
        `
          SELECT
            COALESCE(
              SUM(
                MAX(
                  0,
                  pr.total_cents
                  - COALESCE(
                    (
                      SELECT SUM(pay.amount_cents)
                      FROM v2_payments pay
                      WHERE
                        pay.order_id = o.id
                        AND pay.status = 'approved'
                        AND pay.payment_type != 'refund'
                    ),
                    0
                  )
                  + COALESCE(
                    (
                      SELECT SUM(ref.amount_cents)
                      FROM v2_payments ref
                      WHERE
                        ref.order_id = o.id
                        AND ref.status = 'approved'
                        AND ref.payment_type = 'refund'
                    ),
                    0
                  )
                )
              ),
              0
            ) AS open_cents
          FROM v2_orders o
          INNER JOIN v2_order_pricing pr
            ON pr.order_id = o.id
          WHERE
            pr.payment_method = 'pix'
            AND NOT EXISTS(SELECT 1 FROM v3_paid_cancellations cc WHERE cc.order_id=o.id)
            AND o.status NOT IN (
              'cancelled',
              'finalized'
            )
            AND EXISTS (
              SELECT 1
              FROM v2_payments initial
              WHERE
                initial.order_id = o.id
                AND initial.status = 'approved'
                AND initial.payment_type != 'refund'
            )
        `,
      )
      .first();

  const cashInCents =
    numberValue(
      cash
        ?.cash_in_cents,
    );

  const refundsCents =
    numberValue(
      cash
        ?.refunds_cents,
    );

  const feesCents =
    numberValue(
      cash
        ?.mercado_pago_fee_cents,
    );

  const mercadoPagoFeePendingCount =
    numberValue(
      cash
        ?.mercado_pago_fee_pending_count,
    );

  const netBeforeRefunds =
    numberValue(
      cash
        ?.net_cash_before_refunds_cents,
    );

  return {
    salesCount:
      numberValue(
        sales
          ?.sales_count,
      ),

    salesCents:
      numberValue(
        sales
          ?.sales_cents,
      ),

    cashInCents,

    refundsCents,

    netCashMovementCents:
      netBeforeRefunds
      - refundsCents,

    receivableCents:
      numberValue(
        sales
          ?.receivable_cents,
      ),

    openReceivableAllCents:
      numberValue(
        globalOpen
          ?.open_cents,
      ),

    mercadoPagoFeeCents:
      feesCents,

    mercadoPagoFeePendingCount,

    mercadoPagoFeesComplete:
      mercadoPagoFeePendingCount
      === 0,

    netCashMovementComplete:
      mercadoPagoFeePendingCount
      === 0,

    comboDiscountCents:
      numberValue(
        sales
          ?.combo_discount_cents,
      ),

    couponDiscountCents:
      numberValue(
        sales
          ?.coupon_discount_cents,
      ),

    negotiatedDiscountCents: numberValue(sales?.negotiated_discount_cents),
    manualDiscountCents: numberValue(sales?.manual_discount_cents),

    discountsCents:
      numberValue(
        sales
          ?.combo_discount_cents,
      )
      + numberValue(
        sales
          ?.coupon_discount_cents,
      )
      + numberValue(sales?.negotiated_discount_cents)
      + numberValue(sales?.manual_discount_cents),

    urgencyAmountCents:
      numberValue(
        sales
          ?.urgency_amount_cents,
      ),
  };
}

// Largest remainder: allocate integer cents once, with deterministic tie-breaks.
export function allocateFinanceCents(amount,weights){
 const cents=Math.abs(Math.trunc(Number(amount)||0)),sign=amount<0?-1:1;
 if(!weights.length)return [];
 const safe=weights.map(x=>Math.max(0,Math.trunc(Number(x)||0)));
 if(!safe.some(Boolean))safe[0]=1;
 const total=safe.reduce((n,x)=>n+x,0);
 const parts=safe.map((w,i)=>({i,n:Math.floor(cents*w/total),r:(cents*w)%total}));
 const left=cents-parts.reduce((n,p)=>n+p.n,0);
 for(const p of [...parts].sort((a,b)=>b.r-a.r||a.i-b.i).slice(0,left))p.n++;
 return parts.map(p=>p.n*sign);
}
async function salesByProduct(db,range){
 const rows=(await db.prepare(`
 WITH first_sales AS (
  SELECT p.order_id,MIN(p.paid_at) AS sale_at FROM v2_payments p
  WHERE ${historicalReceipt('p')} AND p.payment_type!='refund' AND p.paid_at IS NOT NULL GROUP BY p.order_id
 )
 SELECT s.order_id,pr.total_cents,snap.quote_json,
  (SELECT json_group_array(json_object('code',x.code,'name',x.name,'weight',x.weight)) FROM
   (SELECT COALESCE(CASE WHEN json_valid(i.configuration_json) THEN json_extract(i.configuration_json,'$.productCode') END,i.item_code) AS code,
      i.name_snapshot AS name,i.unit_price_cents*i.quantity AS weight
    FROM v2_order_items i WHERE i.order_id=s.order_id AND i.item_type='product' ORDER BY i.id) x) AS legacy_products,
  COALESCE((SELECT SUM(CASE WHEN p.payment_type='refund' THEN -p.amount_cents ELSE p.amount_cents END) FROM v2_payments p WHERE p.order_id=s.order_id AND ${historicalReceipt('p')}),0) AS received_gross,
  COALESCE((SELECT SUM(CASE WHEN p.payment_type='refund' THEN -p.amount_cents WHEN p.net_cents IS NOT NULL THEN p.net_cents WHEN p.provider!='mercado_pago' THEN p.amount_cents-COALESCE(p.fee_cents,0) ELSE 0 END) FROM v2_payments p WHERE p.order_id=s.order_id AND ${historicalReceipt('p')}),0) AS received_net,
  (SELECT COUNT(*) FROM v2_payments p WHERE p.order_id=s.order_id AND ${historicalReceipt('p')} AND p.payment_type!='refund' AND p.provider='mercado_pago' AND p.net_cents IS NULL) AS fee_unknown,
  COALESCE((SELECT SUM(cc.amount_cents) FROM v3_cancellation_charges cc WHERE cc.order_id=s.order_id AND cc.charge_key LIKE 'original:%' AND cc.status='refunded' AND cc.refund_confirmed_at IS NOT NULL),0) AS refunded,
  EXISTS(SELECT 1 FROM v3_cancellation_charges cc WHERE cc.order_id=s.order_id AND cc.charge_key LIKE 'original:%' AND (cc.status IN ('review','refund_requested') OR (cc.status='refunded' AND (cc.provider='mercado_pago' OR cc.original_paid_at IS NULL OR cc.refund_confirmed_at IS NULL)))) AS refund_unknown
 FROM first_sales s JOIN v2_order_pricing pr ON pr.order_id=s.order_id
 LEFT JOIN v3_order_checkout_snapshots snap ON snap.order_id=s.order_id
 WHERE julianday(s.sale_at)>=julianday(?) AND julianday(s.sale_at)<julianday(?)
 `).bind(financeUtcBoundary(range.start),financeUtcBoundary(range.endExclusive)).all()).results||[];
 const products=new Map();
 for(const row of rows){
  let lines=[];
  if(row.quote_json){
   try{const q=JSON.parse(row.quote_json);lines=(q.items||[]).filter(x=>x.productCode).map(x=>({code:x.productCode,name:x.productName||x.commercialSnapshot?.product?.name||x.productCode,weight:x.totalCents}));}catch{}
  }else{
   try{lines=JSON.parse(row.legacy_products||'[]');}catch{}
  }
  if(!lines.length)lines=[{code:'unclassified',name:'Produto não identificado',weight:1}];
  const weights=lines.map(x=>x.weight);
  const sales=allocateFinanceCents(row.total_cents,weights),gross=allocateFinanceCents(row.received_gross-row.refunded,weights),net=allocateFinanceCents(row.received_net-row.refunded,weights);
  const counts=new Set();
  for(let i=0;i<lines.length;i++){
   const l=lines[i],key=l.code||'unclassified';
   const p=products.get(key)||{productCode:key,productName:l.name||key,salesCount:0,salesCents:0,receivedGrossCents:0,receivedNetCents:0,netComplete:true};
   if(!counts.has(key)){p.salesCount++;counts.add(key);}
   p.salesCents+=sales[i];p.receivedGrossCents+=gross[i];p.receivedNetCents+=net[i];p.netComplete=p.netComplete&&!row.fee_unknown&&!row.refund_unknown;
   products.set(key,p);
  }
 }
 // Resolve canonical catalogue labels, not the scene-specific legacy label.
 const catalog=(await db.prepare('SELECT code,name FROM v2_products').all()).results||[];
 const names=Object.fromEntries(catalog.map(x=>[x.code,x.name]));
 return [...products.values()].map(p=>({...p,productName:names[p.productCode]||p.productName,receivedNetCents:p.netComplete?p.receivedNetCents:null})).sort((a,b)=>b.salesCents-a.salesCents||b.salesCount-a.salesCount||a.productName.localeCompare(b.productName));
}

async function salesByPaymentMethod(
  db,
  range,
) {
  const result =
    await db
      .prepare(
        `
          WITH first_sales AS (
            SELECT
              p.order_id,
              MIN(p.paid_at) AS sale_at
            FROM v2_payments p
            WHERE
              ${historicalReceipt('p')}
              AND p.payment_type != 'refund'
              AND p.paid_at IS NOT NULL
            GROUP BY p.order_id
          )
          SELECT
            pr.payment_method,

            COUNT(*) AS sales_count,

            COALESCE(
              SUM(pr.total_cents),
              0
            ) AS sales_cents
          FROM first_sales s
          INNER JOIN v2_order_pricing pr
            ON pr.order_id = s.order_id
          WHERE
            julianday(s.sale_at) >= julianday(?)
            AND julianday(s.sale_at) < julianday(?)
          GROUP BY pr.payment_method
          ORDER BY sales_cents DESC
        `,
      )
      .bind(
        financeUtcBoundary(range.start),
        financeUtcBoundary(range.endExclusive),
      )
      .all();

  return (
    result.results
    || []
  )
    .map(
      (row) => ({
        paymentMethod:
          row.payment_method,

        salesCount:
          numberValue(
            row.sales_count,
          ),

        salesCents:
          numberValue(
            row.sales_cents,
          ),
      }),
    );
}

async function cashByProvider(
  db,
  range,
) {
  const result =
    await db
      .prepare(
        `
          SELECT
            provider,
            method,

            COUNT(*) AS movement_count,

            COALESCE(
              SUM(
                CASE
                  WHEN payment_type != 'refund'
                    THEN amount_cents
                  ELSE 0
                END
              ),
              0
            ) AS cash_in_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN payment_type = 'refund'
                    THEN amount_cents
                  ELSE 0
                END
              ),
              0
            ) AS refund_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN payment_type != 'refund' AND provider = 'mercado_pago' AND net_cents IS NOT NULL
                    THEN amount_cents - net_cents
                  WHEN payment_type != 'refund'
                    THEN fee_cents
                  ELSE 0
                END
              ),
              0
            ) AS fee_cents
          FROM v2_payments p
          WHERE
            ${historicalReceipt('p')}
            AND julianday(paid_at) >= julianday(?)
            AND julianday(paid_at) < julianday(?)
          GROUP BY
            provider,
            method
          ORDER BY
            cash_in_cents DESC,
            provider,
            method
        `,
      )
      .bind(
        financeUtcBoundary(range.start),
        financeUtcBoundary(range.endExclusive),
      )
      .all();

  return (
    result.results
    || []
  )
    .map(
      (row) => ({
        provider:
          row.provider,

        method:
          row.method,

        movementCount:
          numberValue(
            row.movement_count,
          ),

        cashInCents:
          numberValue(
            row.cash_in_cents,
          ),

        refundCents:
          numberValue(
            row.refund_cents,
          ),

        feeCents:
          numberValue(
            row.fee_cents,
          ),
      }),
    );
}

function breakdownForMovement(row, grossCents, effectiveFeeCents) {
  if (row.provider !== 'mercado_pago'
    || row.payment_type === 'refund'
    || row.net_cents === null
    || row.net_cents === undefined) return null;

  let payload = {};
  try { payload = JSON.parse(row.provider_payload_json || '{}'); } catch {}
  const verifiedFees = payload?.libriFinance?.collectorFees;
  const parts = [];

  if (Array.isArray(verifiedFees)) {
    for (const item of verifiedFees) {
      const value = Number(item?.amountCents);
      if (!Number.isSafeInteger(value) || value <= 0) continue;
      parts.push({
        label: item.type === 'mercadopago_fee' ? 'Taxa Mercado Pago' : 'Taxa identificada pelo provedor',
        amountCents: value,
      });
    }
  } else {
    // Historical fee_cents saved *before* gross-net correction represented
    // collector fee_details only, and can be lower than the effective fee.
    const previouslyRecorded = Number(row.fee_cents || 0);
    if (previouslyRecorded > 0 && previouslyRecorded < effectiveFeeCents) {
      parts.push({
        label: 'Taxa registrada anteriormente',
        amountCents: previouslyRecorded,
      });
    }
  }

  const sum = parts.reduce((total, item) => total + item.amountCents, 0);
  // Invalid provider details must not be presented as verified deductions.
  if (sum > effectiveFeeCents) {
    return {
      parts: [],
      otherCents: effectiveFeeCents,
      note: 'Detalhamento não disponível para esta transação.',
    };
  }
  return {
    parts,
    otherCents: Math.max(0, effectiveFeeCents - sum),
    note: !Array.isArray(verifiedFees) ? 'Detalhamento parcial ou indisponível no histórico.' : '',
  };
}

async function movementsForRange(
  db,
  range,
  {
    q = '',
    method = '',
    provider = '',
    limit = 50,
    offset = 0,
  } = {},
) {
  const clauses = [
    historicalReceipt('p'),
    'julianday(p.paid_at) >= julianday(?)',
    'julianday(p.paid_at) < julianday(?)',
  ];

  const binds = [
    financeUtcBoundary(range.start),
    financeUtcBoundary(range.endExclusive),
  ];

  const search =
    cleanText(
      q,
      120,
    );

  if (search) {
    const like =
      `%${
        search
      }%`;

    clauses.push(
      `
        (
          o.order_code LIKE ?
          OR o.honoree_display_name LIKE ?
          OR c.name LIKE ?
          OR c.whatsapp LIKE ?
        )
      `,
    );

    binds.push(
      like,
      like,
      like,
      like,
    );
  }

  if (
    [
      'pix',
      'card',
    ].includes(
      method,
    )
  ) {
    clauses.push(
      'p.method = ?',
    );

    binds.push(
      method,
    );
  }

  if (
    [
      'mercado_pago',
      'direct_pix',
    ].includes(
      provider,
    )
  ) {
    clauses.push(
      'p.provider = ?',
    );

    binds.push(
      provider,
    );
  }

  const safeLimit =
    Math.max(
      1,
      Math.min(
        100,
        Number.parseInt(
          limit,
          10,
        )
        || 50,
      ),
    );

  const safeOffset =
    Math.max(
      0,
      Number.parseInt(
        offset,
        10,
      )
      || 0,
    );

  const count=await db.prepare(`SELECT COUNT(*) AS total FROM v2_payments p INNER JOIN v2_orders o ON o.id=p.order_id INNER JOIN v2_customers c ON c.id=o.customer_id WHERE ${clauses.join(' AND ')}`).bind(...binds).first();
  const result =
    await db
      .prepare(
        `
          SELECT
            p.id,
            p.status AS receipt_status,
            EXISTS(SELECT 1 FROM v3_paid_cancellations cc WHERE cc.order_id=p.order_id) AS cancellation_record,
            p.provider,
            p.provider_order_id,
            p.provider_payment_id,
            p.payment_type,
            p.method,
            p.amount_cents,
            p.fee_cents,
            p.net_cents,
            p.installments,
            p.paid_at,
            p.provider_payload_json,

            o.order_code,
            o.honoree_display_name,

            c.name AS customer_name,
            c.whatsapp
          FROM v2_payments p
          INNER JOIN v2_orders o
            ON o.id = p.order_id
          INNER JOIN v2_customers c
            ON c.id = o.customer_id
          WHERE ${
            clauses.join(
              ' AND ',
            )
          }
          ORDER BY
            p.paid_at DESC,
            p.id DESC
          LIMIT ?
          OFFSET ?
        `,
      )
      .bind(
        ...binds,
        safeLimit,
        safeOffset,
      )
      .all();

  const rows = (
    result.results
    || []
  )
    .map(
      (row) => {
        const amountCents =
          numberValue(
            row.amount_cents,
          );

        // The provider can report a partial fee_details breakdown while
        // the actual credited amount has additional deductions.
        // For reconciled payments, gross minus net is the full deduction.
        const feeCents = row.provider === 'mercado_pago'
          && row.net_cents !== null && row.net_cents !== undefined
          ? Math.max(0, amountCents - numberValue(row.net_cents))
          : numberValue(row.fee_cents);

        const isRefund =
          row.payment_type
          === 'refund';

        const feeKnown =
          isRefund
          || row.provider
            !== 'mercado_pago'
          || (
            row.net_cents
            !== null
            && row.net_cents
              !== undefined
          );

        const signedGrossCents =
          isRefund
            ? -amountCents
            : amountCents;

        const signedNetCents =
          isRefund
            ? -amountCents
            : feeKnown
              ? (
                row.net_cents
                === null
                || row.net_cents
                === undefined
                  ? amountCents
                    - feeCents
                  : numberValue(
                    row.net_cents,
                  )
              )
              : null;

        return {
          id:
            row.id,

          paidAt:
            row.paid_at,

          orderCode:
            row.order_code,

          honoreeName:
            row.honoree_display_name,

          customerName:
            row.customer_name,

          whatsapp:
            row.whatsapp,

          provider:
            row.provider,

          providerOrderId:
            row.provider_order_id,

          providerPaymentId:
            row.provider_payment_id,

          paymentType:
            row.payment_type,

          method:
            row.method,

          installments:
            row.installments,

          amountCents:
            signedGrossCents,

          feeCents:
            isRefund
              ? 0
              : feeCents,

          feeKnown,

          feeBreakdown: feeKnown && !isRefund
            ? breakdownForMovement(row, amountCents, feeCents)
            : null,

          netCents:
            signedNetCents,

          netKnown:
            feeKnown,

          direction:
            isRefund
              ? 'out'
              : 'in',

          note:
            (() => {
              try {
                return String(
                  JSON.parse(
                    row.provider_payload_json
                    || '{}',
                  )?.note
                  || '',
                );
              } catch {
                return '';
              }
            })(),

          editable:
            row.provider
            === 'direct_pix'
            && !isRefund && row.receipt_status==='approved' && !row.cancellation_record,
        };
      },
    );
  return {rows,total:Number(count?.total||0),limit:safeLimit,offset:safeOffset};
}

async function openReceivables(
  db,
  {
    limit = 100,
  } = {},
) {
  const safeLimit =
    Math.max(
      1,
      Math.min(
        200,
        Number.parseInt(
          limit,
          10,
        )
        || 100,
      ),
    );

  const result =
    await db
      .prepare(
        `
          SELECT
            o.order_code,
            o.honoree_display_name,
            o.event_date,
            o.status,
            o.delivery_start,
            o.delivery_end,

            c.name AS customer_name,
            c.whatsapp,

            pr.total_cents,

            COALESCE(
              (
                SELECT SUM(pay.amount_cents)
                FROM v2_payments pay
                WHERE
                  pay.order_id = o.id
                  AND pay.status = 'approved'
                  AND pay.payment_type != 'refund'
              ),
              0
            ) AS paid_cents,

            COALESCE(
              (
                SELECT SUM(ref.amount_cents)
                FROM v2_payments ref
                WHERE
                  ref.order_id = o.id
                  AND ref.status = 'approved'
                  AND ref.payment_type = 'refund'
              ),
              0
            ) AS refunded_cents,

            (
              SELECT MIN(initial.paid_at)
              FROM v2_payments initial
              WHERE
                initial.order_id = o.id
                AND initial.status = 'approved'
                AND initial.payment_type != 'refund'
            ) AS sale_at
          FROM v2_orders o
          INNER JOIN v2_customers c
            ON c.id = o.customer_id
          INNER JOIN v2_order_pricing pr
            ON pr.order_id = o.id
          WHERE
            pr.payment_method = 'pix'
            AND NOT EXISTS(SELECT 1 FROM v3_paid_cancellations cc WHERE cc.order_id=o.id)
            AND o.status NOT IN (
              'cancelled',
              'finalized'
            )
            AND EXISTS (
              SELECT 1
              FROM v2_payments initial
              WHERE
                initial.order_id = o.id
                AND initial.status = 'approved'
                AND initial.payment_type != 'refund'
            )
          AND pr.total_cents > COALESCE((SELECT SUM(pay.amount_cents) FROM v2_payments pay WHERE pay.order_id=o.id AND pay.status='approved' AND pay.payment_type!='refund'),0)-COALESCE((SELECT SUM(ref.amount_cents) FROM v2_payments ref WHERE ref.order_id=o.id AND ref.status='approved' AND ref.payment_type='refund'),0)
          ORDER BY
            CASE o.status
              WHEN 'balance_pending'
                THEN 0
              ELSE 1
            END,
            o.delivery_start,
            o.event_date,
            o.created_at
        `,
      )
      .all();

  return (
    result.results
    || []
  )
    .map(
      (row) => {
        const total =
          numberValue(
            row.total_cents,
          );

        const paid =
          numberValue(
            row.paid_cents,
          );

        const refunded =
          numberValue(
            row.refunded_cents,
          );

        const remaining =
          Math.max(
            0,
            total
            - paid
            + refunded,
          );

        return {
          orderCode:
            row.order_code,

          honoreeName:
            row.honoree_display_name,

          customerName:
            row.customer_name,

          whatsapp:
            row.whatsapp,

          eventDate:
            row.event_date,

          status:
            row.status,

          deliveryWindow: {
            start:
              row.delivery_start,

            end:
              row.delivery_end,
          },

          saleAt:
            row.sale_at,

          totalCents:
            total,

          paidCents:
            paid,

          refundedCents:
            refunded,

          remainingCents:
            remaining,
        };
      },
    )
    .filter(
      (row) =>
        row.remainingCents
        > 0,
    );
}

export async function createV2FinancePayment(
  db,
  {
    orderCode,
    amountCents,
    paidDate,
    paymentType,
    note = '',
  } = {},
) {
  const code =
    cleanText(
      orderCode,
      40,
    )
      .toUpperCase();

  if (
    !/^LIBRI-\d+$/
      .test(
        code,
      )
  ) {
    throw new Error(
      'Informe um pedido válido.',
    );
  }

  const cents =
    Number.parseInt(
      amountCents,
      10,
    );

  if (
    !Number.isInteger(cents)
    || cents <= 0
    || cents > 100000000
  ) {
    throw new Error(
      'Informe um valor válido.',
    );
  }

  const day =
    cleanText(
      paidDate,
      10,
    );

  if (
    !isIsoDay(day)
    || day > dateKeyInSaoPaulo()
  ) {
    throw new Error(
      'Informe uma data válida, sem usar uma data futura.',
    );
  }

  const type =
    cleanText(
      paymentType,
      30,
    );

  if (
    ![
      'deposit',
      'balance',
      'full_payment',
      'refund',
    ].includes(
      type,
    )
  ) {
    throw new Error(
      'Tipo de lançamento inválido.',
    );
  }

  const observation =
    cleanText(
      note,
      800,
    );

  const order =
    await db
      .prepare(
        `
          SELECT
            o.id,
            o.order_code,
            o.status,
            o.source,
            o.event_subtype,
            o.briefing_status,
            pr.total_cents,
            pr.payment_method,
            pr.pricing_snapshot_json,
            EXISTS (
              SELECT 1 FROM v2_order_items i
              WHERE i.order_id=o.id AND i.item_type='product'
                AND i.item_code GLOB 'legacy_*'
            ) AS legacy_product
          FROM v2_orders o
          INNER JOIN v2_order_pricing pr
            ON pr.order_id = o.id
          WHERE o.order_code = ?
          LIMIT 1
        `,
      )
      .bind(
        code,
      )
      .first();

  if (!order) {
    throw new Error(
      'Pedido não encontrado.',
    );
  }

  const totals =
    await db
      .prepare(
        `
          SELECT
            COALESCE(
              SUM(
                CASE
                  WHEN status = 'approved'
                    AND payment_type != 'refund'
                    THEN amount_cents
                  ELSE 0
                END
              ),
              0
            ) AS received_cents,

            COALESCE(
              SUM(
                CASE
                  WHEN status = 'approved'
                    AND payment_type = 'refund'
                    THEN amount_cents
                  ELSE 0
                END
              ),
              0
            ) AS refunded_cents
          FROM v2_payments
          WHERE order_id = ?
        `,
      )
      .bind(
        order.id,
      )
      .first();

  const netPaidBefore =
    Math.max(
      0,
      Number(
        totals?.received_cents
        || 0,
      )
      - Number(
        totals?.refunded_cents
        || 0,
      ),
    );

  const totalCents =
    Number(
      order.total_cents
      || 0,
    );

  const remainingBefore =
    Math.max(
      0,
      totalCents
      - netPaidBefore,
    );

  if (
    type
    === 'refund'
    && cents > netPaidBefore
  ) {
    throw new Error(
      'O reembolso não pode ser maior que o valor líquido já recebido.',
    );
  }

  if (
    type
    !== 'refund'
    && cents > remainingBefore
  ) {
    throw new Error(
      'O lançamento não pode ser maior que o saldo ainda aberto do pedido.',
    );
  }

  const stamp =
    new Date()
      .toISOString();

  const paidAt =
    `${day}T12:00:00.000Z`;

  const result =
    await db
      .prepare(
        `
          INSERT INTO v2_payments(
            order_id,
            provider,
            payment_type,
            method,
            status,
            amount_cents,
            fee_cents,
            net_cents,
            provider_payload_json,
            paid_at,
            created_at,
            updated_at
          )
          VALUES (
            ?,
            'direct_pix',
            ?,
            'pix',
            'approved',
            ?,
            0,
            ?,
            ?,
            ?,
            ?,
            ?
          )
        `,
      )
      .bind(
        order.id,
        type,
        cents,
        cents,
        JSON.stringify({
          source:
            'admin_manual',
          note:
            observation,
        }),
        paidAt,
        stamp,
        stamp,
      )
      .run();

  const netPaidAfter =
    type
    === 'refund'
      ? Math.max(
        0,
        netPaidBefore
        - cents,
      )
      : netPaidBefore
        + cents;

  const remainingAfter =
    Math.max(
      0,
      totalCents
      - netPaidAfter,
    );

  const isLegacyOrder = isV2LegacyImport(order, order.legacy_product
    ? [{ item_type: 'product', item_code: 'legacy_import' }] : []);
  // A newly approved Pix must advance legacy/manual orders regardless of
  // whether their briefing was already completed before migration.
  // This also leaves all existing production and delivery stages untouched.
  if (type !== 'refund' && netPaidAfter > 0
    && order.payment_method === 'pix' && order.status === 'awaiting_payment'
    && (order.source === 'manual_whatsapp' || isLegacyOrder)) {
    await reconcileV2LegacyPixStatus(db, code);
  }

  if (
    order.payment_method
    === 'pix'
    && ![
      'cancelled',
      'finalized',
    ].includes(
      order.status,
    )
  ) {
    if (
      remainingAfter === 0
      && order.status
        === 'balance_pending'
    ) {
      await db
        .prepare(
          `
            UPDATE v2_orders
            SET
              status = 'ready_for_delivery',
              next_action = 'Liberar entrega',
              updated_at = ?
            WHERE id = ?
          `,
        )
        .bind(
          stamp,
          order.id,
        )
        .run();
    }

    if (
      remainingAfter > 0
      && order.status
        === 'ready_for_delivery'
    ) {
      await db
        .prepare(
          `
            UPDATE v2_orders
            SET
              status = 'balance_pending',
              next_action = 'Aguardar saldo final',
              updated_at = ?
            WHERE id = ?
          `,
        )
        .bind(
          stamp,
          order.id,
        )
        .run();
    }
  }

  const paymentId =
    Number(
      result
        ?.meta
        ?.last_row_id,
    );

  await db
    .prepare(
      `
        INSERT INTO v2_order_history(
          order_id,
          action_code,
          description,
          metadata_json,
          created_at
        )
        VALUES (?, ?, ?, ?, ?)
      `,
    )
    .bind(
      order.id,
      'finance_payment_added',
      type === 'refund'
        ? 'Reembolso/ajuste financeiro registrado manualmente no admin.'
        : 'Recebimento registrado manualmente no admin.',
      JSON.stringify({
        paymentId,
        paymentType:
          type,
        amountCents:
          cents,
        paidAt,
        note:
          observation,
      }),
      stamp,
    )
    .run();

  return {
    id:
      paymentId,
    orderCode:
      order.order_code,
    paymentType:
      type,
    amountCents:
      cents,
    paidAt,
    remainingCents:
      remainingAfter,
  };
}

// An administrative correction is an annulment of an erroneous manual entry,
// not a refund and never a deletion from the audit trail.
export async function voidV2FinancePayment(db, paymentId, { reason, confirmation } = {}) {
  const id = Number(paymentId);
  const note = cleanText(reason, 500);
  if (!Number.isSafeInteger(id) || id < 1 || confirmation !== 'ANULAR' || note.length < 8) {
    throw new Error('Digite ANULAR e explique a correção (pelo menos 8 caracteres).');
  }
  const row = await db.prepare(`
    SELECT p.id, p.order_id, p.provider, p.status, p.amount_cents,
           p.payment_type, p.paid_at, o.order_code, o.status AS order_status,
           pr.total_cents, pr.payment_method
    FROM v2_payments p
    INNER JOIN v2_orders o ON o.id=p.order_id
    INNER JOIN v2_order_pricing pr ON pr.order_id=o.id
    WHERE p.id=? LIMIT 1
  `).bind(id).first();
  if (!row) throw new Error('Lançamento não encontrado.');
  if (row.provider !== 'direct_pix' || row.status !== 'approved' || row.payment_type === 'refund') {
    throw new Error('Somente entradas Pix manuais ativas podem ser anuladas. O Mercado Pago não é alterado.');
  }
  // Correcting accounting history does not reverse or reopen a completed
  // production order. A manual Pix duplicate must remain correctable even
  // after delivery or administrative cancellation.
  const closedOrder = ['finalized', 'cancelled'].includes(row.order_status);
  const stamp = new Date().toISOString();
  // Re-check status in the write so a repeated click cannot undo it twice.
  const result = await db.prepare(`
    UPDATE v2_payments SET status='cancelled', updated_at=?
    WHERE id=? AND provider='direct_pix' AND status='approved' AND payment_type!='refund'
  `).bind(stamp,id).run();
  if (Number(result.meta?.changes || 0) !== 1) {
    throw new Error('Esse lançamento já foi corrigido. Atualize o financeiro.');
  }
  const totals = await db.prepare(`
    SELECT COALESCE(SUM(CASE WHEN status='approved' AND payment_type!='refund'
      THEN amount_cents WHEN status='approved' AND payment_type='refund'
      THEN -amount_cents ELSE 0 END),0) AS paid_cents
    FROM v2_payments WHERE order_id=?
  `).bind(row.order_id).first();
  const remainingCents = Math.max(0, Number(row.total_cents || 0) - Number(totals?.paid_cents || 0));
  if (row.order_status === 'ready_for_delivery' && remainingCents > 0) {
    await db.prepare(`
      UPDATE v2_orders SET status='balance_pending',
        next_action='Aguardar saldo final',updated_at=?
      WHERE id=? AND status='ready_for_delivery'
    `).bind(stamp,row.order_id).run();
  }
  await db.prepare(`
    INSERT INTO v2_order_history(order_id,action_code,description,metadata_json,created_at)
    VALUES(?, 'finance_payment_voided',
      'Lançamento Pix manual anulado por correção administrativa.',?,?)
  `).bind(row.order_id,JSON.stringify({
    paymentId:id, amountCents:Number(row.amount_cents || 0),
    paidAt:row.paid_at,reason:note,confirmation,
    orderStatusAtCorrection: row.order_status,
    closedOrderPreserved: closedOrder,
    remainingCentsAfterCorrection: remainingCents,
  }),stamp).run();
  return {
    id,
    orderCode:row.order_code,
    remainingCents,
    voided:true,
    closedOrderPreserved:closedOrder,
    orderStatus:row.order_status,
  };
}

export async function updateV2FinancePayment(
  db,
  paymentId,
  {
    amountCents,
    paidDate,
    paymentType,
  } = {},
) {
  const id =
    Number.parseInt(
      paymentId,
      10,
    );

  if (
    !Number.isInteger(id)
    || id <= 0
  ) {
    throw new Error(
      'Lançamento financeiro inválido.',
    );
  }

  const row =
    await db
      .prepare(
        `
          SELECT
            p.id,
            p.order_id,
            p.provider,
            p.payment_type,
            p.status,
            p.amount_cents,
            p.paid_at,
            o.order_code,
            o.status AS order_status,
            pr.total_cents,
            pr.payment_method
          FROM v2_payments p
          INNER JOIN v2_orders o
            ON o.id = p.order_id
          INNER JOIN v2_order_pricing pr
            ON pr.order_id = o.id
          WHERE p.id = ?
          LIMIT 1
        `,
      )
      .bind(
        id,
      )
      .first();

  if (!row) {
    throw new Error(
      'Lançamento não encontrado.',
    );
  }

  if (
    row.provider
    !== 'direct_pix'
    || row.status
      !== 'approved'
    || row.payment_type
      === 'refund'
  ) {
    throw new Error(
      'Somente lançamentos Pix manuais podem ser corrigidos. Pagamentos do Mercado Pago são conciliados pelo provedor.',
    );
  }

  const cents =
    Number.parseInt(
      amountCents,
      10,
    );

  if (
    !Number.isInteger(cents)
    || cents <= 0
    || cents > 100000000
  ) {
    throw new Error(
      'Informe um valor válido.',
    );
  }

  const day =
    cleanText(
      paidDate,
      10,
    );

  if (
    !isIsoDay(day)
    || day > dateKeyInSaoPaulo()
  ) {
    throw new Error(
      'Informe uma data de recebimento válida, até hoje. Datas futuras não são recebimentos.',
    );
  }

  const type =
    cleanText(
      paymentType,
      30,
    );

  if (
    ![
      'deposit',
      'balance',
      'full_payment',
    ].includes(type)
  ) {
    throw new Error(
      'Tipo de lançamento inválido.',
    );
  }

  const stamp =
    new Date()
      .toISOString();

  const paidAt =
    `${day}T12:00:00.000Z`;

  await db
    .prepare(
      `
        UPDATE v2_payments
        SET
          payment_type = ?,
          amount_cents = ?,
          fee_cents = 0,
          net_cents = ?,
          paid_at = ?,
          updated_at = ?
        WHERE id = ?
      `,
    )
    .bind(
      type,
      cents,
      cents,
      paidAt,
      stamp,
      id,
    )
    .run();

  const totals =
    await db
      .prepare(
        `
          SELECT
            COALESCE(
              SUM(
                CASE
                  WHEN payment_type != 'refund'
                    THEN amount_cents
                  ELSE -amount_cents
                END
              ),
              0
            ) AS paid_cents
          FROM v2_payments
          WHERE
            order_id = ?
            AND status = 'approved'
        `,
      )
      .bind(
        row.order_id,
      )
      .first();

  const remaining =
    Math.max(
      0,
      Number(
        row.total_cents
        || 0,
      )
      - Number(
        totals
          ?.paid_cents
        || 0,
      ),
    );

  if (
    row.payment_method
    === 'pix'
    && ![
      'cancelled',
      'finalized',
    ].includes(
      row.order_status,
    )
  ) {
    if (
      remaining === 0
      && row.order_status
        === 'balance_pending'
    ) {
      await db
        .prepare(
          `
            UPDATE v2_orders
            SET
              status = 'ready_for_delivery',
              next_action = 'Liberar entrega',
              updated_at = ?
            WHERE id = ?
          `,
        )
        .bind(
          stamp,
          row.order_id,
        )
        .run();
    }

    if (
      remaining > 0
      && row.order_status
        === 'ready_for_delivery'
    ) {
      await db
        .prepare(
          `
            UPDATE v2_orders
            SET
              status = 'balance_pending',
              next_action = 'Aguardar saldo final',
              updated_at = ?
            WHERE id = ?
          `,
        )
        .bind(
          stamp,
          row.order_id,
        )
        .run();
    }
  }

  await db
    .prepare(
      `
        INSERT INTO v2_order_history(
          order_id,
          action_code,
          description,
          metadata_json,
          created_at
        )
        VALUES (
          ?,
          'finance_payment_corrected',
          'Lançamento financeiro corrigido manualmente no admin.',
          ?,
          ?
        )
      `,
    )
    .bind(
      row.order_id,
      JSON.stringify({
        paymentId:
          id,
        before: {
          amountCents:
            Number(
              row.amount_cents
              || 0,
            ),
          paidAt:
            row.paid_at,
          paymentType:
            row.payment_type,
        },
        after: {
          amountCents:
            cents,
          paidAt,
          paymentType:
            type,
        },
      }),
      stamp,
    )
    .run();

  return {
    id,
    orderCode:
      row.order_code,
    amountCents:
      cents,
    paidAt,
    paymentType:
      type,
    remainingCents:
      remaining,
  };
}

export async function getV2FinanceDashboard(
  db,
  filters = {},
) {
  const range =
    resolveFinanceRange(
      filters,
    );

  const [
    summary,
    byProduct,
    byPaymentMethod,
    byProvider,
    movements,
    receivables,
  ] =
    await Promise.all([
      summaryForRange(
        db,
        range,
      ),

      salesByProduct(
        db,
        range,
      ),

      salesByPaymentMethod(
        db,
        range,
      ),

      cashByProvider(
        db,
        range,
      ),

      movementsForRange(
        db,
        range,
        filters,
      ),

      openReceivables(
        db,
      ),
    ]);

  const [supplemental,refunds]=await Promise.all([getV3SupplementFinance(db,range),getV3RefundFinance(db,range)]);
  let productionCosts = {};
  try {
    const row = await db.prepare(
      "SELECT value FROM v2_settings WHERE key = 'production_costs_json'",
    ).first();
    const obj = JSON.parse(row?.value || '{}');
    if (obj && typeof obj === 'object' && !Array.isArray(obj)) productionCosts = obj;
  } catch {}
  const enrichedProducts = byProduct.map(row => {
    const costConfigured = Object.hasOwn(productionCosts, row.productCode);
    const unitCostCents = costConfigured ? Number(productionCosts[row.productCode]) : null;
    const totalCostCents = costConfigured ? unitCostCents * row.salesCount : null;
    return {
      ...row,
      averageTicketCents: row.salesCount ? Math.round(row.salesCents / row.salesCount) : 0,
      unitCostCents,
      totalCostCents,
      estimatedMarginCents: totalCostCents === null || !row.netComplete ? null : row.receivedNetCents - totalCostCents,
      costConfigured,
    };
  });

  return {
    range,

    summary:combineV3FinanceSummary(summary,supplemental,refunds),
    supplemental,
    refunds,

    breakdown: {
      byProduct: enrichedProducts,

      byPaymentMethod,

      byProvider,
    },

    movements:movements.rows,
    movementPagination:{total:movements.total,limit:movements.limit,offset:movements.offset},
    receivables,
  };
}

export async function getV2FinanceSummary(
  db,
  filters = {},
) {
  const range =
    resolveFinanceRange(
      filters,
    );

  return {
    range,

    summary:combineV3FinanceSummary(await summaryForRange(db,range),await getV3SupplementFinance(db,range),await getV3RefundFinance(db,range)),
  };
}

// Aggregate-only commercial report; never include customers, order codes, notes or links.
export async function getV2MarketingReport(db,filters={}){
 const range=resolveFinanceRange(filters);
 const today=dateKeyInSaoPaulo();
 const end=range.end>today?today:range.end;
 if(end<range.start)throw new Error('Selecione um período já iniciado.');
 const selected={...range,end,endExclusive:addDays(end,1)};
 const monthMode=['this_month','previous_month'].includes(range.preset);
 const priorStart=monthMode?previousMonthStart(range.start):range.preset==='year'?String(Number(range.start.slice(0,4))-1)+'-01-01':addDays(range.start,-Math.round((Date.parse(selected.endExclusive)-Date.parse(range.start))/DAY_MS));
 const days=Math.round((Date.parse(selected.endExclusive)-Date.parse(range.start))/DAY_MS);
 const priorLimit=monthMode?range.start:range.preset==='year'?range.start:addDays(priorStart,days);
 const priorEndExclusive=monthMode&&range.end<=today?priorLimit:range.preset==='year'&&range.end<=today?priorLimit:[addDays(priorStart,days),priorLimit].sort()[0];
 const previous={start:priorStart,end:addDays(priorEndExclusive,-1),endExclusive:priorEndExclusive};
 const bounds=[financeUtcBoundary(selected.start),financeUtcBoundary(selected.endExclusive)];
 const readSummary=async x=>combineV3FinanceSummary(await summaryForRange(db,x),await getV3SupplementFinance(db,x),await getV3RefundFinance(db,x));
 const [summary,prior,products,created,delivered,legacy,addons,goal,supplementKinds,catalog]=await Promise.all([
  readSummary(selected),readSummary(previous),salesByProduct(db,selected),
  db.prepare("SELECT COUNT(*) AS n,SUM(CASE WHEN status='cancelled' THEN 1 ELSE 0 END) AS cancelled FROM v2_orders WHERE julianday(created_at)>=julianday(?) AND julianday(created_at)<julianday(?)").bind(...bounds).first(),
  db.prepare("SELECT family,COUNT(*) AS n FROM v3_order_services WHERE delivered_at IS NOT NULL AND production_status='delivered' AND julianday(delivered_at)>=julianday(?) AND julianday(delivered_at)<julianday(?) GROUP BY family").bind(...bounds).all(),
  db.prepare("SELECT COUNT(*) AS n FROM v2_orders o WHERE o.status='finalized' AND o.finalized_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM v3_order_checkout_snapshots s WHERE s.order_id=o.id) AND julianday(o.finalized_at)>=julianday(?) AND julianday(o.finalized_at)<julianday(?)").bind(...bounds).first(),
  db.prepare(`WITH first_sales AS (SELECT p.order_id,MIN(p.paid_at) AS sale_at FROM v2_payments p WHERE ${historicalReceipt('p')} AND p.payment_type!='refund' AND p.paid_at IS NOT NULL GROUP BY p.order_id)
   SELECT i.item_code AS code,SUM(i.quantity) AS n FROM first_sales s JOIN v2_order_items i ON i.order_id=s.order_id WHERE i.item_type='addon' AND julianday(s.sale_at)>=julianday(?) AND julianday(s.sale_at)<julianday(?) GROUP BY i.item_code ORDER BY n DESC,i.item_code`).bind(...bounds).all(),
  db.prepare("SELECT value FROM v2_settings WHERE key='monthly_revenue_goal_cents'").first(),
  db.prepare("SELECT COALESCE(json_extract(offer_json,'$.kind'),'extras') AS kind,COUNT(*) AS n,SUM(total_cents) AS cents FROM v3_service_supplements WHERE applied_at IS NOT NULL AND julianday(applied_at)>=julianday(?) AND julianday(applied_at)<julianday(?) GROUP BY kind").bind(...bounds).all(),
  db.prepare("SELECT code,name FROM v2_products UNION ALL SELECT code,name FROM v2_addons").all()
 ]);
 const brl=n=>new Intl.NumberFormat('pt-BR',{style:'currency',currency:'BRL'}).format(Number(n||0)/100);
 const date=s=>s.split('-').reverse().join('/');
 const period=x=>date(x.start)+' a '+date(x.end);
 const labels={convite:'Convites digitais',identidade_visual:'Identidades visuais',retrospectiva:'Retrospectivas'};
 const catalogNames=new Map((catalog.results||[]).map(x=>[x.code,x.name]));
 const productLines=products.map(x=>({name:catalogNames.get(x.productCode)||'Produto não identificado no catálogo',count:x.salesCount,cents:x.salesCents}));
 const ticket=x=>x.salesCount?Math.round(x.originalSalesCents/x.salesCount):null;
 const pct=(n,p)=>p>0?new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1,signDisplay:'always'}).format((n-p)/p):'sem base anterior';
 const deliveryCount=(delivered.results||[]).reduce((n,x)=>n+Number(x.n),Number(legacy?.n||0));
 const goalCents=Math.max(10000,Number(goal?.value||200000));
 const lines=['RELATÓRIO COMERCIAL | LIBRI CONVITES','Período: '+period(selected),'Horário de Brasília. Dados consolidados do Libri Pedidos.','',
 'VENDAS E FINANCEIRO',
 'Pedidos cadastrados no período (inclui rascunhos e não pagos): '+Number(created?.n||0),
 'Desses, cancelados no estado atual: '+Number(created?.cancelled||0),
 'Pedidos com primeiro pagamento no período: '+summary.salesCount,
 'Contratações originais: '+brl(summary.originalSalesCents),
 'Complementos aplicados: '+brl(summary.supplementalSalesCents),
 'Vendas contratadas (total): '+brl(summary.salesCents),
 'Recebimentos brutos no caixa: '+brl(summary.cashInCents),
 'Devoluções: '+brl(summary.refundsCents),
 'Recebido após devoluções, antes das taxas: '+brl(summary.cashInCents-summary.refundsCents),
 'Taxas de pagamento: '+(summary.mercadoPagoFeesComplete?brl(summary.mercadoPagoFeeCents):'a conciliar'),
 'Movimento líquido: '+(summary.netCashMovementComplete?brl(summary.netCashMovementCents):'a conciliar'),
 'Saldo a receber das vendas do período (posição atual): '+brl(summary.receivableCents),
 'Saldo total em aberto (posição atual): '+brl(summary.openReceivableAllCents),
 'Descontos registrados: '+brl(summary.discountsCents),
 'Ticket médio das contratações originais: '+(ticket(summary)===null?'sem vendas':brl(ticket(summary))),
 '',
 'PRODUTOS CONTRATADOS (primeiro pagamento no período)',
 ...productLines.map(x=>x.name+': '+x.count+' contratação(ões) | '+brl(x.cents)),
 ...(!productLines.length?['Sem contratações registradas.']:[]),
 'Um pedido combinado pode contar em mais de um produto; não some essas quantidades como pedidos.',
 '',
 'ADICIONAIS E COMPLEMENTOS',
 ...(addons.results||[]).map(x=>(catalogNames.get(x.code)||'Adicional '+String(x.code).replace(/[^a-zA-Z0-9_-]/g,''))+': '+x.n+' unidade(s) contratada(s) originalmente'),
 ...(supplementKinds.results||[]).map(x=>(({extras:'Adicionais posteriores',upgrade:'Upgrades',new_service:'Novos serviços'})[x.kind]||'Outros complementos')+': '+x.n+' contratação(ões) | '+brl(x.cents)),
 '',
 'PRODUÇÃO E ENTREGAS',
 'Serviços entregues no período com data registrada: '+deliveryCount,
 ...(delivered.results||[]).map(x=>(labels[x.family]||'Outros serviços')+': '+x.n),
 'Pedidos anteriores à V3 finalizados no período: '+Number(legacy?.n||0),
 '',
 'COMPARAÇÃO | '+period(previous),
 'Vendas anteriores: '+brl(prior.salesCents)+' | Variação: '+pct(summary.salesCents,prior.salesCents),
 'Pedidos pagos anteriormente: '+prior.salesCount+' | Variação: '+pct(summary.salesCount,prior.salesCount),
 'Recebimentos anteriores: '+brl(prior.cashInCents)+' | Variação: '+pct(summary.cashInCents,prior.cashInCents),
 'Ticket médio anterior: '+(ticket(prior)===null?'sem vendas':brl(ticket(prior)))+' | Variação: '+(ticket(summary)===null||ticket(prior)===null?'sem base comparável':pct(ticket(summary),ticket(prior))),
 ...(monthMode?['Meta mensal atualmente configurada: '+brl(goalCents),'Meta atingida (recebimentos menos devoluções): '+new Intl.NumberFormat('pt-BR',{style:'percent',maximumFractionDigits:1}).format(Math.max(0,summary.cashInCents-summary.refundsCents)/goalCents),'A meta histórica não é armazenada neste relatório.']:[]),
 '',
 'Observações: vendas são medidas pelo primeiro pagamento e complementos aplicados; recebimentos e entregas pelas respectivas datas. Não representam alcance, engajamento ou atribuição ao Instagram. Entregas sem data registrada não entram na contagem. Valores de saldo são a posição atual, não o saldo histórico no encerramento do mês.'];
 return {text:lines.join('\n'),filename:'libri-relatorio-'+selected.start+'-'+selected.end+'.txt',range:{start:selected.start,end:selected.end}};
}
