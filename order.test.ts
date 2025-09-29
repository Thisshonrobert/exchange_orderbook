import { describe, it, expect, beforeEach } from "bun:test";
import { orderbook, bookWithQuantity } from "./orderbook.js";
import { fillOrder } from "./index.js";
 

const RESET_ORDERBOOK = () => {
  orderbook.bids = [
    { price: 100, quantity: 5, side: 'bid', orderId: 'b1' },
    { price: 99, quantity: 10, side: 'bid', orderId: 'b2' },
  ];
  orderbook.asks = [
    { price: 105, quantity: 8, side: 'ask', orderId: 'a1' },
    { price: 106, quantity: 10, side: 'ask', orderId: 'a2' },
  ];

  bookWithQuantity.bids = { 100: 5, 99: 10 };
  bookWithQuantity.asks = { 105: 8, 106: 10 };
};

describe("Order Matching Tests", () => {
  beforeEach(() => {
    RESET_ORDERBOOK();
  });

  it("should fill a buy order partially against existing asks", () => {
    const result = fillOrder("t1", 105, 5, "buy");
    expect(result.status).toBe("accepted");
    expect(result.executedQty).toBe(5);
    expect(result.fills.length).toBe(1);
    expect(orderbook.asks[0]!.quantity).toBe(3); // 8-5
    expect(bookWithQuantity.asks[105]).toBe(3);
  });

  it("should fill a sell order against existing bids, but stop at lower prices", () => {
  const result = fillOrder("t2", 100, 6, "sell");
  expect(result.status).toBe("accepted");
  expect(result.executedQty).toBe(5); // only filled at 100
  expect(result.fills.length).toBe(1);
  expect(bookWithQuantity.bids[100]).toBeUndefined(); // bid removed
});

  it("should add unmatched buy order to orderbook", () => {
    const result = fillOrder("t3", 103, 4, "buy");
    expect(result.status).toBe("accepted");
    expect(result.executedQty).toBe(0);
    const lastBid = orderbook.bids[orderbook.bids.length - 1];
    expect(lastBid!.price).toBe(103);
    expect(lastBid!.quantity).toBe(4);
    expect(bookWithQuantity.bids[103]).toBe(4);
  });

  it("should reject IOC buy order if cannot fully fill", () => {
    const result = fillOrder("t4", 105, 10, "buy", "ioc");
    expect(result.status).toBe("rejected");
    expect(result.executedQty).toBe(0);
    expect(result.fills.length).toBe(0);
  });

  it("should accept IOC buy order if fully fillable", () => {
    const result = fillOrder("t5", 106, 8, "buy", "ioc");
    expect(result.status).toBe("accepted");
    expect(result.executedQty).toBe(8);
    expect(result.fills.length).toBe(1);
  });

  it("should handle multiple fills and place leftover into bids", () => {
  const result = fillOrder("t6", 106, 20, "buy");
  expect(result.executedQty).toBe(18); // 8 + 10 filled
  expect(orderbook.asks.length).toBe(0); // all asks consumed
  const leftover = orderbook.bids.find(b => b.orderId === "t6");
  expect(leftover?.quantity).toBe(2); // leftover goes into bids
});
});
