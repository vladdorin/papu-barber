// Sincronizarea scorurilor salvate offline: când aplicația revine în prim-plan sau revine internetul,
// trimite scorurile care așteaptă (pentru toate jocurile cu coadă locală).
import { AppState } from 'react-native';
import * as Network from 'expo-network';
import { runSubmit, snakeSubmit } from '../api';
import { flushPending as flushRun } from './run/pending';
import { flushPending as flushSnake } from './snake/pending';

export function flushAllScores() {
  return Promise.all([flushRun(runSubmit).catch(() => 0), flushSnake(snakeSubmit).catch(() => 0)]);
}

let started = false;
export function startScoreSync() {
  if (started) return () => {};
  started = true;
  flushAllScores();
  const app = AppState.addEventListener('change', (s) => {
    if (s === 'active') flushAllScores();
  });
  let wasOnline = true;
  let net = null;
  try {
    net = Network.addNetworkStateListener(({ isConnected, isInternetReachable }) => {
      const online = !!isConnected && isInternetReachable !== false;
      if (online && !wasOnline) flushAllScores();
      wasOnline = online;
    });
  } catch (e) {
    // fără modulul de rețea (ex. pe web vechi): rămâne sincronizarea la revenirea în aplicație
  }
  return () => {
    started = false;
    app.remove();
    net?.remove?.();
  };
}
