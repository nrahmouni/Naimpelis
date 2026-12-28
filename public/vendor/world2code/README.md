<div align="center">

# World2Code:
### Rethinking the Role of Video Diffusion in Code World Models

[**Xuechen Wang**](mailto:wangxuechen@westlake.edu.cn "Email Xuechen Wang")<sup>1&#42;</sup> · [**Yangguang Zhang**](mailto:zhangyangguang@westlake.edu.cn "Email Yangguang Zhang")<sup>1&#42;</sup> · [**Yanming Yang**](https://2hitee.github.io/)<sup>1</sup> · [**Bingshan Hu**](mailto:hubingshan@westlake.edu.cn "Email Bingshan Hu")<sup>1</sup><br>[**Wenguan Wang**](https://sites.google.com/view/wenguanwang)<sup>2</sup> · [**Weiwei Xu**](https://person.zju.edu.cn/en/0015060/850077.html)<sup>2</sup> · [**Chi Zhang**](https://icoz69.github.io/)<sup>1[✉︎](mailto:chizhang@westlake.edu.cn "Email Chi Zhang")</sup>

<sup>1</sup> AGI Lab, Westlake University &emsp;&emsp; <sup>2</sup> Zhejiang University<br><sup>&#42;</sup> Equal contribution &nbsp;&nbsp; [✉︎](mailto:chizhang@westlake.edu.cn "Email Chi Zhang") Corresponding author

[**Project page**](https://kevinwang363.github.io/World2Code/) &nbsp; · &nbsp; [**Paper (arXiv)**](https://arxiv.org/abs/2612.41084) &nbsp; · &nbsp; [**BibTeX**](#citation) &nbsp; · &nbsp; [**Explore the worlds**](#demo-gallery) &nbsp; · &nbsp; [**Run locally**](#quick-start)

</div>

World2Code turns video into executable 3D worlds. Fixed skeletons guide human motion, while video models generate fine-grained actions and appearance.

## Timeline

- **Available now** — [Six demos](#demo-gallery) with 3D worlds, proxy videos, render prompts and first frames.
- **Coming soon** — Full source code for the World2Code agent.
- **Future work** — We plan to train a video model specifically for multi-granularity proxy conditioning and publicly release its weights.

## Demo gallery

<table>
<tr>
<td width="50%" valign="top">
<a href="https://kevinwang363.github.io/World2Code/?evolution=cafe#evolution"><img src="demos/cafe/preview.jpg" width="100%" alt="Garden café"></a>
<br><strong>Garden café</strong> · Take over · 42.6 s<br>
<a href="demos/cafe/">World &amp; controls</a> · <a href="demos/cafe/render/prompts.json">Prompts</a> · <a href="demos/cafe/render/first.png">First frame</a>
</td>
<td width="50%" valign="top">
<a href="https://kevinwang363.github.io/World2Code/?evolution=rabbit#evolution"><img src="demos/rabbit-hole/preview.jpg" width="100%" alt="Rabbit hole"></a>
<br><strong>Rabbit hole</strong> · Take over · 20.2 s<br>
<a href="demos/rabbit-hole/">World &amp; controls</a> · <a href="demos/rabbit-hole/render/prompts.json">Prompts</a> · <a href="demos/rabbit-hole/render/first.png">First frame</a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://kevinwang363.github.io/World2Code/?scene=park#playgrounds"><img src="demos/bicycle/preview.jpg" width="100%" alt="Bicycle"></a>
<br><strong>Bicycle</strong> · Take over · 19.4 s<br>
<a href="demos/bicycle/">World &amp; controls</a> · <a href="demos/bicycle/render/prompts.json">Prompts</a> · <a href="demos/bicycle/render/first.png">First frame</a>
</td>
<td width="50%" valign="top">
<a href="https://kevinwang363.github.io/World2Code/?scene=hall#playgrounds"><img src="demos/museum/preview.jpg" width="100%" alt="Museum"></a>
<br><strong>Museum</strong> · Take over · 16.6 s<br>
<a href="demos/museum/">World &amp; controls</a> · <a href="demos/museum/render/prompts.json">Prompts</a> · <a href="demos/museum/render/first.png">First frame</a>
</td>
</tr>
<tr>
<td width="50%" valign="top">
<a href="https://kevinwang363.github.io/World2Code/?scene=track#playgrounds"><img src="demos/racing/preview.jpg" width="100%" alt="Racing"></a>
<br><strong>Racing</strong> · Take over · 15.0 s<br>
<a href="demos/racing/">World &amp; controls</a> · <a href="demos/racing/render/prompts.json">Prompts</a> · <a href="demos/racing/render/first.png">First frame</a>
</td>
<td width="50%" valign="top">
<a href="https://kevinwang363.github.io/World2Code/?scene=duel#playgrounds"><img src="demos/wukong/preview.jpg" width="100%" alt="Wukong · Staff duel"></a>
<br><strong>Wukong · Staff duel</strong> · Live duel · 10.0 s<br>
<a href="demos/wukong/">World &amp; controls</a> · <a href="demos/wukong/render/prompts.json">Prompts</a> · <a href="demos/wukong/render/first.png">First frame</a>
</td>
</tr>
</table>

Each demo includes its original first frame, and later segments use frames from earlier renders.

## Quick start

```bash
git clone --depth 1 https://github.com/Westlake-AGI-Lab/World2Code.git
cd World2Code
python3 -m http.server 8000 --bind 127.0.0.1
```

Open [the local player](http://127.0.0.1:8000/) in a desktop browser with WebGL 2. The demos run offline without a model or API key. Comparison videos stream from the project page.

Replay follows the recorded poses. **Take over** switches to the live simulation. In Garden café and Rabbit hole, follow the on-screen keys to trigger actions and move between scenes. Rendered videos stay fixed.

## Citation

```bibtex
@misc{wang2026world2coderethinkingrolevideo,
  title={World2Code: Rethinking the Role of Video Diffusion in Code World Models},
  author={Xuechen Wang and Yangguang Zhang and Yanming Yang and Bingshan Hu
          and Wenguan Wang and Weiwei Xu and Chi Zhang},
  year={2026},
  eprint={2612.41084},
  archivePrefix={arXiv},
  primaryClass={cs.CV},
  url={https://arxiv.org/abs/2612.41084},
}
```

## Acknowledgments

We thank the authors of [Code World Model](https://buaacyw.github.io/cwm/) and [Code World Model 2.0](https://github.com/inclusionAI/CodeWorldModel) for sharing their code and models. We also thank the [Three.js](https://threejs.org/) and [Rapier](https://rapier.rs/) contributors for the graphics and physics libraries behind our demos.
