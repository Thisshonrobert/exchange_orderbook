import express from "express";

import { orderbook, bookWithQuantity } from "./orderbook.js";

import { OrderInputSchema } from "./zod.js";

const BASE_ASSET = 'BTC';
const QUOTE_ASSET = 'USD';
let GLOBAL_TRADE_ID = 0;

interface Fill {
    "price": number,
    "qty": number,
    "tradeId": number,
}


const app = express();
app.use(express.json());

app.post('/api/v1/order', (req, res) => {
  const order = OrderInputSchema.safeParse(req.body);
  if (!order.success) {
    res.status(400).send(order.error.message);
    return;
  }

  const { baseAsset, quoteAsset, price, quantity, side, kind } = order.data;
  const orderId = getOrderId();

  if (baseAsset !== BASE_ASSET || quoteAsset !== QUOTE_ASSET) {
    res.status(400).send('Invalid base or quote asset');
    return;
  }

  const {status, executedQty, fills } = fillOrder(orderId, price, quantity, side, kind);

  res.send({
    orderId,
    status,
    executedQty,
    fills
  });
});

app.listen(3000, () => {
  console.log('Server is running on port 3000');
});


function getOrderId(): string {
    return Math.random().toString(36).substring(2, 15) + Math.random().toString(36).substring(2, 15); // Math.random creates 0.9847489.. , toString(36) converts to base36 (0-9, a-z), substring removes "0."
}

function getFillAmount(price: number, quantity: number, side: "buy" | "sell"): number {
    let remaining = quantity;
    let fillAmount = 0;
    if (side === "buy") {
        for (let i = 0; i < orderbook.asks.length; i++) {
            const ask = orderbook.asks[i];
            if (ask!.price <= price) {
                const f = Math.min(remaining, ask!.quantity);
                fillAmount += f;
                remaining -= f;
                if (remaining <= 0) break;
            } else break; // breaks when asks are higher than price     
        }
    } else {
        for (let i = 0; i < orderbook.bids.length; i++) {
            const bid = orderbook.bids[i];
            if (bid!.price >= price) {
                const f = Math.min(remaining, bid!.quantity);
                fillAmount += f;
                remaining -= f;
                if (remaining <= 0) break;
            } else break; // breaks when bids are lower than price

        }
    }
    return fillAmount;
}

export function fillOrder(orderId: string, price: number, quantity: number, side: "buy" | "sell", type?: "ioc"): { status: "accepted" | "rejected", executedQty: number, fills: Fill[] } {
    const fills: Fill[] = [];
    let executedQty = 0;
    const MaxFillAmount = getFillAmount(price, quantity, side);

    if (type === "ioc" && MaxFillAmount < quantity) { // Immediate or Cancel
        return { status: "rejected", executedQty: 0, fills: [] };
    }
    orderbook.bids.sort((a, b) => b.price - a.price); // highest price first ,descending
    orderbook.asks.sort((a, b) => a.price - b.price); // lowest price first ,ascending

    if (side === "buy") {
        let remaining = quantity;
        for (let i = 0; i < orderbook.asks.length && remaining > 0;) {
            const o = orderbook.asks[i];
            if (o!.price <= price) {
                const fill = Math.min(remaining, o!.quantity);
                o!.quantity -= fill;
                bookWithQuantity.asks[o!.price] = (bookWithQuantity.asks[o!.price] || 0) - fill;
                fills.push({ price: o!.price, qty: fill, tradeId: GLOBAL_TRADE_ID++ });
                executedQty += fill;
                remaining -= fill;
                if (o!.quantity === 0) {
                    orderbook.asks.splice(i, 1);
                    if (bookWithQuantity.asks[o!.price] === 0) delete bookWithQuantity.asks[o!.price];
                } else {
                    i++; // only advance if we didn't remove
                }
            } else {
                break; // asks are price-ordered ascending: stop when price > incoming price
            }
        }
        if (remaining > 0) {
            orderbook.bids.push({ price, quantity: remaining, side: 'bid', orderId });
            bookWithQuantity.bids[price] = (bookWithQuantity.bids[price] || 0) + remaining;
        }
    } else {
        let remaining = quantity;
        for (let i = 0; i < orderbook.bids.length && remaining > 0;) {
            const o = orderbook.bids[i];
            if (o!.price >= price) {
                const fill = Math.min(remaining, o!.quantity);
                o!.quantity -= fill;
                bookWithQuantity.bids[o!.price] = (bookWithQuantity.bids[o!.price] || 0) - fill;
                fills.push({ price: o!.price, qty: fill, tradeId: GLOBAL_TRADE_ID++ });
                executedQty += fill;
                remaining -= fill;
                if (o!.quantity === 0) {
                    orderbook.bids.splice(i, 1);
                    if (bookWithQuantity.bids[o!.price] === 0) delete bookWithQuantity.bids[o!.price];
                } else {
                    i++; // only advance if we didn't remove
                }
            } else {
                break; // bids are price-ordered descending: stop when price < incoming price
            }
        }
        if (remaining > 0) {
            orderbook.asks.push({ price, quantity: remaining, side: 'ask', orderId });
            bookWithQuantity.asks[price] = (bookWithQuantity.asks[price] || 0) + remaining;
        }


    }
    return {
        status: 'accepted',
        executedQty,
        fills
    }
}