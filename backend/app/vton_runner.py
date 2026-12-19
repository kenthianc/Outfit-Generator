"""Run local FASHN VTON in its dedicated inference environment."""

import argparse
import json
from pathlib import Path


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--manifest', required=True)
    parser.add_argument('--weights', required=True)
    parser.add_argument('--device', default='cuda', choices=['cuda', 'cpu'])
    parser.add_argument('--height', type=int, default=864)
    parser.add_argument('--width', type=int, default=576)
    parser.add_argument('--steps', type=int, default=30)
    args = parser.parse_args()

    import numpy as np
    import torch
    from PIL import Image, ImageOps
    from safetensors.torch import load_file
    from fashn_vton import TryOnPipeline
    from fashn_vton.dwpose import DWposeDetector
    from fashn_vton.tryon_mmdit import TryOnModel
    from fashn_human_parser import FashnHumanParser

    class PreviewPipeline(TryOnPipeline):
        def _setup_tryon_model(self):
            self.inference_dtype = torch.float32
            if self.device.type == 'cuda':
                self.inference_dtype = torch.bfloat16 if torch.cuda.get_device_capability()[0] >= 8 else torch.float16
            self.logger.info(f'Local preview precision: {self.inference_dtype}, resolution: {args.width}x{args.height}')
            # Materialize the checkpoint directly to avoid allocating two full models in VRAM.
            with torch.device('meta'):
                self.tryon_model = TryOnModel(input_shape=(args.height, args.width))
            state = load_file(str(Path(self.weights_dir) / 'model.safetensors'), device='cpu')
            self.tryon_model.load_state_dict(state, assign=True)
            self.tryon_model.to(self.device, dtype=self.inference_dtype).eval()
            del state

        def _setup_pose_model(self):
            self.pose_model = DWposeDetector(checkpoints_dir=str(Path(self.weights_dir) / 'dwpose'), device='cpu')

        def _setup_hp_model(self):
            self.hp_model = FashnHumanParser(device='cpu')

    if args.device == 'cuda' and not torch.cuda.is_available():
        raise RuntimeError('CUDA is not available in the try-on environment.')
    torch.set_num_threads(4)
    manifest = json.loads(Path(args.manifest).read_text(encoding='utf-8'))
    pipeline = PreviewPipeline(weights_dir=args.weights, device=args.device)
    with Image.open(manifest['person']) as photo:
        current = ImageOps.exif_transpose(photo).convert('RGB')

    for step, garment in enumerate(manifest['garments'], start=1):
        with Image.open(garment['path']) as source:
            garment_image = ImageOps.exif_transpose(source).convert('RGBA')
            background = Image.new('RGB', garment_image.size, 'white')
            background.paste(garment_image, mask=garment_image.getchannel('A'))
        result = pipeline(
            person_image=current, garment_image=background,
            category=garment['category'], garment_photo_type=garment.get('photo_type', 'flat-lay'),
            num_timesteps=args.steps, seed=42 + step,
        )
        current = result.images[0].convert('RGB')
        if float(np.asarray(current, dtype=np.float32).std()) < 3:
            raise RuntimeError('The model produced an unusable preview.')
        progress = Path(manifest['progress'])
        temporary = progress.with_suffix('.tmp')
        temporary.write_text(str(step), encoding='utf-8')
        temporary.replace(progress)
        if torch.cuda.is_available():
            torch.cuda.empty_cache()

    current.save(manifest['output'], format='JPEG', quality=92)


if __name__ == '__main__':
    main()
