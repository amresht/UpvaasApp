import os
import shutil
import json
import glob

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
assets_dir = os.path.join(BASE_DIR, 'assets')
xcassets_dir = os.path.join(BASE_DIR, 'UpvaasApp/Assets.xcassets')

# Ensure xcassets_dir exists
os.makedirs(xcassets_dir, exist_ok=True)

# First, clean up existing generated .imageset folders and .html files in xcassets_dir
for item in os.listdir(xcassets_dir):
    if item.endswith('.imageset') or item.endswith('.html'):
        path = os.path.join(xcassets_dir, item)
        if os.path.isdir(path):
            shutil.rmtree(path)
        else:
            os.remove(path)

# Also remove any stray image files in the root of xcassets
for ext in ['.jpeg', '.jpg', '.png']:
    for f in glob.glob(os.path.join(xcassets_dir, f'*{ext}')):
        os.remove(f)

image_groups = {}

for filename in os.listdir(assets_dir):
    src_path = os.path.join(assets_dir, filename)
    if not os.path.isfile(src_path):
        continue
    
    if filename.endswith('.html'):
        shutil.copy(src_path, os.path.join(xcassets_dir, filename))
        continue
    
    # Process images
    # Possible extensions: .png, .jpeg, .jpg
    name, ext = os.path.splitext(filename)
    scale = "1x"
    base_name = name
    
    if name.endswith('@2x'):
        scale = "2x"
        base_name = name[:-3]
    elif name.endswith('@3x'):
        scale = "3x"
        base_name = name[:-3]
        
    if base_name not in image_groups:
        image_groups[base_name] = {}
        
    image_groups[base_name][scale] = filename

for base_name, scales in image_groups.items():
    imageset_dir = os.path.join(xcassets_dir, f"{base_name}.imageset")
    os.makedirs(imageset_dir, exist_ok=True)
    
    images_json = []
    for s in ["1x", "2x", "3x"]:
        if s in scales:
            shutil.copy(os.path.join(assets_dir, scales[s]), os.path.join(imageset_dir, scales[s]))
            images_json.append({
                "filename": scales[s],
                "idiom": "universal",
                "scale": s
            })
        else:
            images_json.append({
                "idiom": "universal",
                "scale": s
            })
            
    contents = {
        "images": images_json,
        "info": {
            "author": "xcode",
            "version": 1
        }
    }
    
    with open(os.path.join(imageset_dir, "Contents.json"), "w") as f:
        json.dump(contents, f, indent=2)
        f.write('\n')

print("Sync completed successfully.")
