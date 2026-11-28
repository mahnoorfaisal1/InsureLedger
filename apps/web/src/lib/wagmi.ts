'use client';

import { createConfig, http } from 'wagmi';
import { avalancheFuji, foundry } from 'wagmi/chains';
import { injected } from 'wagmi/connectors';

export const wagmiConfig = createConfig({
  chains: [avalancheFuji, foundry],
  connectors: [injected()],
  transports: {
    [avalancheFuji.id]: http('https://api.avax-test.network/ext/bc/C/rpc'),
    [foundry.id]: http('http://127.0.0.1:8545'),
  },
});
