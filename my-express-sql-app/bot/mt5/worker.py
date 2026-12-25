"""The MetaTrader 5 side of bot/mt5.js, which starts this file. It is not meant to be run by hand.

Reads one JSON request per line and answers each with one line of JSON, until the input ends.
It can only trade on a DEMO account: send() is the one place that places orders, and it refuses any other.
"""
import json
import re
import sys
import time
import traceback

import MetaTrader5 as mt5

MAGIC = 84826  # "TITAN" on a phone keypad. Marks the bot's trades, so the ones you open yourself are left alone.
SLIPPAGE = 20  # how many points the price may move while an order is on its way

TIMEFRAMES = {
    "1m": mt5.TIMEFRAME_M1, "5m": mt5.TIMEFRAME_M5, "15m": mt5.TIMEFRAME_M15, "30m": mt5.TIMEFRAME_M30,
    "1h": mt5.TIMEFRAME_H1, "4h": mt5.TIMEFRAME_H4, "1d": mt5.TIMEFRAME_D1,
}
SECONDS = {"1m": 60, "5m": 300, "15m": 900, "30m": 1800, "1h": 3600, "4h": 14400, "1d": 86400}
SENT = (mt5.TRADE_RETCODE_DONE, mt5.TRADE_RETCODE_DONE_PARTIAL, mt5.TRADE_RETCODE_PLACED)
UNSURE = (mt5.TRADE_RETCODE_TIMEOUT, mt5.TRADE_RETCODE_CONNECTION)
REFUSED = {
    mt5.TRADE_RETCODE_CLIENT_DISABLES_AT: "Algo Trading is off in MetaTrader 5. Click the Algo Trading button in its toolbar.",
    mt5.TRADE_RETCODE_SERVER_DISABLES_AT: "The broker does not allow automatic trading on this account.",
    mt5.TRADE_RETCODE_MARKET_CLOSED: "The market for this symbol is closed right now.",
    mt5.TRADE_RETCODE_NO_MONEY: "The demo account does not have enough free money for this trade.",
    mt5.TRADE_RETCODE_INVALID_STOPS: "The stop loss or take profit is too close to the price for this symbol. Use a larger percentage.",
}
ENDED_BY = {
    mt5.DEAL_REASON_SL: "Stop loss", mt5.DEAL_REASON_TP: "Take profit", mt5.DEAL_REASON_SO: "Closed by the broker: not enough money",
    mt5.DEAL_REASON_CLIENT: "Closed by hand", mt5.DEAL_REASON_MOBILE: "Closed by hand", mt5.DEAL_REASON_WEB: "Closed by hand",
}

login = None  # number of the account this run trades on
clock_shift = None  # seconds the broker's clock is ahead of UTC, once known
last_quote = {}  # symbol -> (time of its newest quote, when that was seen)
last_news = {}  # symbol -> when a new quote came in last


class Problem(Exception):
    """Something a person can act on. The text is shown in the bot log as it is.

    kind: "refused" - it surely did not happen, "unsure" - an order may or may not have gone through,
          "lost" - like unsure, and there is no contact with MetaTrader any more.
    """

    def __init__(self, text, kind="refused"):
        super().__init__(text)
        self.kind = kind


def failed(action):
    code, text = mt5.last_error()
    if code <= mt5.RES_E_INTERNAL_FAIL:
        return Problem(f"Lost contact with MetaTrader 5 ({text}). Is it still open?", "lost")
    return Problem(f"MetaTrader 5 could not {action}: {text} ({code})")


def demo_account():
    """The account MetaTrader is logged in to. Fails unless it is the demo account this run trades on."""
    account = mt5.account_info()
    if account is None:
        raise failed("read the account")
    if account.trade_mode != mt5.ACCOUNT_TRADE_MODE_DEMO:
        raise Problem("MetaTrader 5 is logged in to an account that is not a demo account. This bot only trades on demo accounts.")
    if login is not None and account.login != login:
        raise Problem(f"MetaTrader 5 was switched to another account. Log in to {login} again, or stop and start the bot.")
    return account


def price_of(symbol):
    market, quote = mt5.symbol_info(symbol), mt5.symbol_info_tick(symbol)
    if market is None or quote is None:
        raise failed(f"read the price of {symbol}")
    if quote.bid <= 0 or quote.ask <= 0:  # nothing came in yet. Without a price there would be no stop loss either
        raise Problem(f"MetaTrader 5 has no price for {symbol} yet.")
    return market, quote


def find_symbol(wanted):
    """The broker's own spelling of a symbol. Many brokers add an ending, such as EURUSDm or EURUSD.a."""
    spellings = (wanted, wanted.replace("/", ""))
    for name in spellings:
        if mt5.symbol_info(name) is not None:
            return name
    names = [s.name for s in mt5.symbols_get() or ()]
    for text in (s.upper() for s in spellings):
        same = [n for n in names if n.upper() == text]
        # Endings look like m, .a, _i or Cash. Others are another market: EUR must not turn into EURUSDm, or US into US30.
        longer = [n for n in names if n.upper().startswith(text) and re.match("[^A-Z0-9]|[A-Z][a-z]", n[len(text):])]
        if same or longer:
            return min(same or longer, key=len)
    similar = [n for n in names if n.upper().startswith(wanted[:3].upper())][:5] or names[:3]
    raise Problem(f"This MetaTrader 5 account has no symbol {wanted}. Enter one from its Market Watch window, for example: {', '.join(similar)}.")


def watch(symbol):
    """Looks whether new quotes come in, and learns the broker's clock from them: MetaTrader gives times on that clock,
    not in UTC.

    Just after it opened, MetaTrader can show quotes from yesterday or from before the weekend, and more of those can
    arrive late. So a quote only counts as new when it is a moment newer than the one seen a moment ago.
    """
    global clock_shift
    quote, now = mt5.symbol_info_tick(symbol), time.monotonic()
    if quote is None:
        return
    before, seen = last_quote.get(symbol, (quote.time_msc, now))
    if now - seen < 60:
        if 0 < quote.time_msc - before < 300_000:
            last_news[symbol] = now
        if 0 < quote.time_msc - before < 60_000:
            clock_shift = round((quote.time - time.time()) / 1800) * 1800
    last_quote[symbol] = (quote.time_msc, now)


def is_live(symbol):
    return symbol in last_news and time.monotonic() - last_news[symbol] < 300


def connect(symbol, lots, path, account):
    """Connects to the MetaTrader 5 that is installed here, opening it if needed, and checks that trading can work."""
    global login
    if not (mt5.initialize(path) if path else mt5.initialize()):
        code, text = mt5.last_error()
        if "not found" in text:
            raise Problem("MetaTrader 5 is not installed on this computer. Install it and log in to a demo account (see the README).")
        raise Problem(f"MetaTrader 5 did not answer ({text}). Open it, log in to your demo account, then start the bot again.")

    give_up = time.monotonic() + 30  # MetaTrader needs a moment to log in when it was opened just now
    while True:
        info, terminal = mt5.account_info(), mt5.terminal_info()
        if info and info.login and terminal and terminal.connected:
            break
        if time.monotonic() > give_up:
            raise Problem("MetaTrader 5 is open but not connected to an account. Log in to your demo account there, then start the bot again.")
        time.sleep(0.5)

    login = account
    info = demo_account()
    login = info.login
    if terminal.tradeapi_disabled:
        raise Problem('MetaTrader 5 blocks this bot. Open Tools > Options > Expert Advisors and untick "Disable automatic trading via external Python API".')
    if not terminal.trade_allowed:
        raise Problem(REFUSED[mt5.TRADE_RETCODE_CLIENT_DISABLES_AT])
    if not info.trade_allowed or not info.trade_expert:
        raise Problem("This account may not place trades. Log in with its trading password, not the read-only (investor) password.")

    name = find_symbol(symbol)
    if not mt5.symbol_select(name, True):  # shows it in Market Watch, which is needed to get its prices
        raise failed(f"open {name}")
    market = mt5.symbol_info(name)
    if market is None:
        raise failed(f"open {name}")
    if market.trade_mode != mt5.SYMBOL_TRADE_MODE_FULL:
        raise Problem(f"The broker does not allow normal trading in {name}. Choose another symbol.")
    steps = lots / market.volume_step
    if not market.volume_min <= lots <= market.volume_max or abs(steps - round(steps)) > 1e-6:
        raise Problem(f"{name} is traded in lots of {market.volume_min:g} to {market.volume_max:g}, in steps of {market.volume_step:g}. "
                      "Change the lots on the Bot page.")

    give_up = time.monotonic() + 3
    while clock_shift is None and time.monotonic() < give_up:
        watch(name)
        time.sleep(0.1)
    return {"login": info.login, "server": info.server, "currency": info.currency, "balance": info.balance,
            "symbol": name, "clockShift": clock_shift}


def candles(symbol, timeframe, count):
    watch(symbol)
    market, quote = mt5.symbol_info(symbol), mt5.symbol_info_tick(symbol)  # before the candles, so never newer than those
    rows = mt5.copy_rates_from_pos(symbol, TIMEFRAMES[timeframe], 0, count)
    if rows is None or market is None or quote is None:
        raise failed(f"read the prices of {symbol}")
    # The newest candles can also be missing for a moment, while MetaTrader still loads them.
    # (Symbols that are charted by their last trade can really have no newer candle.)
    late = len(rows) == 0 or quote.time >= int(rows[-1]["time"]) + 2 * SECONDS[timeframe]
    return {
        "clockShift": clock_shift,
        "live": is_live(symbol),
        "loading": late and market.chart_mode == mt5.SYMBOL_CHART_MODE_BID,
        "rows": [[int(r["time"]), float(r["open"]), float(r["high"]), float(r["low"]), float(r["close"])] for r in rows],
    }


def describe(position):
    return {
        "ticket": str(position.identifier),  # unlike position.ticket, this never changes
        "symbol": position.symbol,
        "side": "long" if position.type == mt5.POSITION_TYPE_BUY else "short",
        "lots": position.volume,
        "entry": position.price_open,
        "price": position.price_current,
        "profit": position.profit + position.swap,
        "stopLoss": position.sl,
        "takeProfit": position.tp,
        "time": position.time,
    }


def ending(ticket):
    """How a trade ended, or None while there is no proof that it did."""
    deals = mt5.history_deals_get(position=int(ticket))
    if deals is None:
        raise failed("read the trade history")
    ends = [d for d in deals if d.entry != mt5.DEAL_ENTRY_IN]
    closed = sum(d.volume for d in ends)
    if not ends or closed + 1e-9 < sum(d.volume for d in deals if d.entry == mt5.DEAL_ENTRY_IN):
        return None
    costs = sum(d.commission + d.swap + d.fee for d in deals)
    last = max(ends, key=lambda d: d.time_msc)
    return {
        "ticket": ticket,
        "price": sum(d.price * d.volume for d in ends) / closed,
        "fee": -costs,
        "profit": sum(d.profit for d in deals) + costs,
        "why": ENDED_BY.get(last.reason),
        "time": last.time,
    }


def positions():
    found = mt5.positions_get()
    if found is None:
        raise failed("read the open trades")
    return found


def sync(tickets):
    """What changed: the balance, the bot's open trades, and which of `tickets` have ended."""
    account = demo_account()
    terminal = mt5.terminal_info()
    if terminal is None or not terminal.connected:
        raise Problem("MetaTrader 5 has no connection to the broker right now.")
    now_open = positions()
    gone = set(tickets) - {str(p.identifier) for p in now_open}
    ended = [ending(t) for t in gone]
    return {
        "balance": account.balance,
        "open": [describe(p) for p in now_open if p.magic == MAGIC],
        "ended": [e for e in ended if e],
    }


def send(symbol, buy, lots, **more):
    """Places one market order. Nothing else here places orders, and this only does so on the demo account."""
    demo_account()
    market, quote = price_of(symbol)
    # Each symbol accepts only some ways of filling an order: bit 1 is "all or nothing", bit 2 "as much as possible".
    filling = mt5.ORDER_FILLING_FOK if market.filling_mode & 1 else mt5.ORDER_FILLING_IOC if market.filling_mode & 2 else mt5.ORDER_FILLING_RETURN
    result = mt5.order_send({
        "action": mt5.TRADE_ACTION_DEAL,
        "symbol": symbol,
        "volume": float(lots),
        "type": mt5.ORDER_TYPE_BUY if buy else mt5.ORDER_TYPE_SELL,
        "price": float(quote.ask if buy else quote.bid),
        "deviation": SLIPPAGE,
        "magic": MAGIC,
        "comment": "TITAN",
        "type_time": mt5.ORDER_TIME_GTC,
        "type_filling": filling,
        **more,
    })
    if result is None:
        raise failed("send the order")
    if result.retcode in UNSURE:
        raise Problem(f"The broker did not confirm the order ({result.comment}). The bot will check whether it went through.", "unsure")
    if result.retcode not in SENT:
        raise Problem(REFUSED.get(result.retcode, f"The broker refused the order: {result.comment} ({result.retcode})"))


def wait_for(look, seconds=5):
    """Looks until there is something to see: MetaTrader can be a moment behind the broker."""
    give_up = time.monotonic() + seconds
    while not (found := look()) and time.monotonic() < give_up:
        time.sleep(0.1)
    return found


def open_trade(symbol, side, lots, stopLoss, takeProfit):
    account = demo_account()
    before = {p.identifier for p in positions()}
    if account.margin_mode != mt5.ACCOUNT_MARGIN_MODE_RETAIL_HEDGING and any(p.symbol == symbol for p in positions()):
        raise Problem(f"This type of account holds one trade per symbol, and there already is one in {symbol} that is not the bot's.")

    market, quote = price_of(symbol)
    price, up = (quote.ask, 1) if side == "long" else (quote.bid, -1)
    tick = market.trade_tick_size or market.point  # prices only exist in steps of this size
    levels = {}
    for name, percent in (("sl", -up * stopLoss), ("tp", up * takeProfit)):
        level = round(round(price * (1 + percent / 100) / tick) * tick, market.digits)
        if percent and level > 0:
            levels[name] = float(level)
    send(symbol, side == "long", lots, **levels)

    try:
        new = wait_for(lambda: [p for p in positions() if p.magic == MAGIC and p.symbol == symbol and p.identifier not in before])
    except Problem as problem:
        raise Problem(str(problem), "unsure")  # the order did go through, so it must not be sent again
    return describe(new[0]) if new else None


def close_trade(ticket):
    for p in positions():
        if str(p.identifier) == ticket:
            send(p.symbol, p.type == mt5.POSITION_TYPE_SELL, p.volume, position=p.ticket)
            wait_for(lambda: ending(ticket))


METHODS = {"connect": connect, "candles": candles, "sync": sync, "open": open_trade, "close": close_trade}


def main():
    sys.stdin.reconfigure(encoding="utf-8")
    sys.stdout.reconfigure(encoding="utf-8", newline="\n")
    for line in sys.stdin:
        request = json.loads(line)
        answer = {"id": request["id"]}
        try:
            answer["result"] = METHODS[request["method"]](**request["params"])
        except Problem as problem:
            answer.update(error=str(problem), kind=problem.kind)
        except Exception as error:
            traceback.print_exc()
            answer.update(error=f"Unexpected problem in the MetaTrader connection: {type(error).__name__}", kind="lost")
        print(json.dumps(answer), flush=True)
    mt5.shutdown()


main()
