"""Relays local port 443 to github.com and repeats a TLS hello that gets no answer.

About one connection in a hundred from the CI runners to github.com opens, has its hello
acknowledged and then never hears back, while a new connection is answered at once. git waits five
minutes on such a connection. Nothing has reached the client at that point, so the relay sends the
same hello on a new connection and the client never notices. TLS stays end to end: the relay only
copies bytes.

Start it before github.com is pointed at 127.0.0.1 in /etc/hosts: it looks the real addresses up
once, when it starts.
"""

import asyncio
import socket
import time

ADDRESSES = sorted(
    {
        info[4][0]
        for info in socket.getaddrinfo(
            "github.com", 443, socket.AF_INET, socket.SOCK_STREAM
        )
    }
)
# An answer normally arrives within 0.2 seconds.
ANSWER_SECONDS = 2
ATTEMPTS = 10


async def copy(reader, writer):
    copied = 0
    try:
        while data := await reader.read(65536):
            writer.write(data)
            await writer.drain()
            copied += len(data)
        if writer.can_write_eof():
            writer.write_eof()
    except OSError:
        writer.close()
    return copied


async def answered(hello, attempt):
    """Opens a connection, sends the hello and waits for the first bytes of the answer."""
    reader, writer = await asyncio.open_connection(
        ADDRESSES[attempt % len(ADDRESSES)], 443
    )
    try:
        writer.write(hello)
        answer = await reader.read(65536)
    except BaseException:
        writer.close()
        raise
    if not answer:
        writer.close()
        raise ConnectionError("closed before answering")
    return reader, writer, answer


async def serve(client_reader, client_writer):
    upstream_writer = None
    started = time.monotonic()
    try:
        header = await client_reader.readexactly(5)
        hello = header + await client_reader.readexactly(
            int.from_bytes(header[3:5], "big")
        )
        for attempt in range(ATTEMPTS):
            try:
                upstream_reader, upstream_writer, answer = await asyncio.wait_for(
                    answered(hello, attempt), ANSWER_SECONDS
                )
                break
            except (TimeoutError, OSError):
                print("no answer, repeating the hello", flush=True)
        else:
            return
        answered_after = time.monotonic() - started
        client_writer.write(answer)
        _, received = await asyncio.gather(
            copy(client_reader, upstream_writer), copy(upstream_reader, client_writer)
        )
        print(
            f"answered after {answered_after:.1f}s and {attempt} repeats, "
            f"{received >> 20} MB in {time.monotonic() - started:.1f}s",
            flush=True,
        )
    except (OSError, asyncio.IncompleteReadError):
        pass
    finally:
        client_writer.close()
        if upstream_writer:
            upstream_writer.close()


async def main():
    server = await asyncio.start_server(serve, "127.0.0.1", 443)
    print("listening", flush=True)
    await server.serve_forever()


asyncio.run(main())
