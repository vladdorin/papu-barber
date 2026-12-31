// Alege o poză din telefon (sau din calculator, pe web) și o micșorează înainte de încărcare.
import * as ImagePicker from 'expo-image-picker';
import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';

const MAX_W = 1400;

// Întoarce adresa locală a pozei (jpg) sau null dacă s-a renunțat. Selectorul de sistem nu cere permisiuni.
export async function pickPhoto() {
  const res = await ImagePicker.launchImageLibraryAsync({ mediaTypes: ['images'], allowsEditing: true, aspect: [8, 5], quality: 1 });
  const a = res.canceled ? null : res.assets?.[0];
  if (!a) return null;
  const ctx = ImageManipulator.manipulate(a.uri);
  if (a.width > MAX_W) ctx.resize({ width: MAX_W });
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return out.uri;
}
