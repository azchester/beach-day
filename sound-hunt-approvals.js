(function (root) {
  "use strict";
  // Release reviewers add the version, review record and exact asset digests
  // after reviewing the picture and spoken name together, or the letter cue.
  const approvals = {
    "words": {
      "ant": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "993b4763bf710271780e3f69e2bd0ae8c33f844ff6c855610d9e9264818f0e01",
        "artSha256": "25b7863bd2be14c5e28cfbe3ba673349c2756e0cbe9a348449a1fdd13449e66a"
      },
      "apple": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ff128204b13e9753d7c0f2449a23f8146ad5d6ed91960d9c8e7ba71c82b4bdcd",
        "artSha256": "668092247bcea3e66deeeb78d979025f956af712f941dec316db9da2847a4a72"
      },
      "ax": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c747445ef4dfcc8f5268ec3ab021309fad21e43b1ce0a4633fa4c28eea9abf50",
        "artSha256": "12bd34197d8af87d0a72f6436f0740729a81685aeb2d0dc4069cb7e6acbc7397"
      },
      "alligator": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "aba00d7bacbb83c697768344bcac2a45a86f24d6d1f40cfeb465c07eab75b822",
        "artSha256": "95345ae134e785c110df161fcdfbb4ba9ef2c6011bc3c86f05321a3b77ddd0c5"
      },
      "astronaut": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "13adaeaa32a81acc7b7ba05638355f8cd610a32b72543c04f02bd992bafda8c5",
        "artSha256": "9d40316193cb0c9a9ced8a50f66f48b2b71030601f9b64711dd3d565d9e39d2a"
      },
      "ball": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c2381d95d1542b7204bcf080b7b0934fa6063c4f9bae31c542cbfd2ecf194863",
        "artSha256": "b2401df4946516cb604b858bc0aa938b9127a295a0911a700aa88247fa13e5d3"
      },
      "bear": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a4908d227fff4d57cd668b2570b76b8570df438fdf69d46fbfc5a30bc7be0a12",
        "artSha256": "530937c3b7a5c2ffbf42e78d04fab5a5fef6030065c641f6d82f1dd6e2a92bcf"
      },
      "boat": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "33db23862cbc5e8c57115e5eefc0dba3494fd2ef202b46c92dcccaa0f08b37b3",
        "artSha256": "e78c3cfde3fbb62aca9f6989608634a2b13a77e00a8eafeab946d183676c6f34"
      },
      "banana": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a075dff8478eb197ddc42296ef773eccd6e8035beae15b15f55e66546ea6c79f",
        "artSha256": "d1fcfb09228578ddded019792732802067d44858eb535f43e49cd0f635dfaf5a"
      },
      "bed": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8538379c0d04e473443dee0d27ae51f794206105f067c61114cba5099ca58825",
        "artSha256": "87ee7606e5742701bf65fcca8bae7eb7480b67d32a303e7cf2e547adc8b35595"
      },
      "cup": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8ca239886b9c82a2d3f172db2c8b0d7e06de2588e4ee182861287e89535baff8",
        "artSha256": "f66a8e88d156f58123438d5c5212eb8e68b192b05bb79b00ce51bd6e9a58ec3f"
      },
      "cat": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "21e8d680e618f96927ca54a67ce47499beddbd80500a788458830b2382b1e3c6",
        "artSha256": "76c2e92d856893445d0e007f7f5ff63a9ef3e281548092324e1c8d96061ab805"
      },
      "cow": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "dec85366bbffbc8ee7a9117cfc5d7567c0a660ff1ec5fd92ad0a8392bf2881cc",
        "artSha256": "cf2716a6bbe88546a2520a9eb4379eb17b86044508f525f13652b07740673c25"
      },
      "crab": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "46b5a177175b00e261a5ffe4e38ff8b82067e0cbca4573159347b16896c2b673",
        "artSha256": "7b63f355d4821c7dc641d332ccce9b4194260831b43b791ec6161aacedf8e56c"
      },
      "cake": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e3305a3b3ddf1c3387e454410e3861d005a8406f9d486111c318b4c6959da13f",
        "artSha256": "759a3b3ce54ef5ac2c3042c5ba36a7be47a159267e7c64e8b3ddd3cc879116b1"
      },
      "dog": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "683101d8634487c11dd045648da05ba6e9cb310e95de6dccd8a5c7c38e56c60d",
        "artSha256": "754feaba8ab1f92e1ea1b9a4c2e8e83cf209562a081b4bd24d1c701c67c2ad8c"
      },
      "duck": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6d305dac94d5433354d11b05eb9505ab28bb9d6fc1312aab1b8e674a55b3edce",
        "artSha256": "34fb334ad667b91e8b60b61d900ef3fc6deb5575541fd8ecf9c34ac1fe4826d8"
      },
      "drum": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cbb92950a7e025d3ea58e4592f9771a2bba4fdc46b1378e29229d0bc7f1833b3",
        "artSha256": "f731c801e780b5307dd60606cea15961a9ef8a38e1502d3c6956ae6281391d8c"
      },
      "doll": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d338c69b96ada0f449c811f0939efdca2100c17c146cf94ee2d75ba4e7f22539",
        "artSha256": "0b103313521fb4b0db7f852837a7593f1eddc8fc910774ca8dcc36ced1d9e031"
      },
      "desk": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "394ac7dc69251ce74975021c2b14c31ed6aa62d1b3851f7d3c89ffef1ebeb451",
        "artSha256": "10038cd10aafe92b907523632d08748f47a3da2327eba9ec7f708fccc5e60a06"
      },
      "egg": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7292c9ac8d30b303743366614804178facb27faa74ee170edb038037ee706e8a",
        "artSha256": "987ef459d617fa73f2b812db5da79edc0c1bc8eec71b0ac1327b419064ff5fa3"
      },
      "elbow": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ee04d895172ddc10113c22504dc36d1e1149d30060771074d62e13f01f50b7a3",
        "artSha256": "1801e6c64f40c5c8e336aef1100ef4db45da3bed6eaebbb730080b6dc7bfaff9"
      },
      "elephant": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2db44b27843f11a909001f4b7312ccd7947c4ab33e07c582d7eb85c9621a7035",
        "artSha256": "4e5d0e2a6eff8f7b70a08c7de810d2a5a847e341bf7c4eedbfd866b85418e8c5"
      },
      "elf": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d7aef50d18730c384c6d4693f3cfce0b9194c78885ea9a430be8106b7f756c1b",
        "artSha256": "124422137ae8f2547413f81253bd9c9025e011febd83db354d8810082ac2f551"
      },
      "engine": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e4627e9c286e0f5b36d65319fd498909976fd3f1546c8caae70b13aeaf62b545",
        "artSha256": "924e5c8c70bbad2d5b2f423a7f0c0620026f24d8b0924b5fcc9127e937bd291c"
      },
      "fish": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3651a1359c9ed3b24bf99a7bccb30db72052ea4b30095de9b279cc594a68d3a8",
        "artSha256": "aa6a53e358e1973b91e8262a3561b6fafe74fccfbfe81f3d3ed7b5340bc31b41"
      },
      "fan": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3939ebacf29ad18ce014a3ab7d57a58c5e6e1eeb200b07468163dc23e8dc73fb",
        "artSha256": "97e8ecd2bf7fda130bedce2cbbdef1850e42be8dbaa476e99b25fca3dc3f78f1"
      },
      "fork": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a5c4e001fee9dd805482b56849fbf7588fb761d034d2eaf38fb25a2e91a24cfa",
        "artSha256": "84810e194e300caa2da43df5019ba657aacf33e4e040c4415b8481a30b4022a8"
      },
      "feet": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "dcf1100398b8fa04e8544dbead732eb7d8cd25c85ea3de99bae7e791f6bfdec7",
        "artSha256": "55588362a732a6fbe291086e898b3c430a3cef3d6ff09b5de17951020222c8df"
      },
      "feather": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "075a78e0b3b262ba207fd39a8a63dde09d847f68f76d4274a1116ac58f61ae39",
        "artSha256": "8599c5af349809fe33f7b16f55b00d00901242ba561069d5fc0083597f5a42f3"
      },
      "goat": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2205173e706c1c8080f3aa3bc6fdb1376dc26e90241f335e1084daee68feff1d",
        "artSha256": "ec14062e3946f989817f33d0a90558e183d2d5654faeb26f97345116e5836eaa"
      },
      "gate": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "741e91eb646740de76e3acb085b1212c1e2fb7c162187ae00c7cb400647e1be4",
        "artSha256": "33653eb23f47cf33f54e37d87460e6e3f9b8c5b1403b98d413c52867d956c38e"
      },
      "gum": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cc43d655b1088c9eeccc58a50e7c7106c69638f0edb9314ca55d2dc9823f3f39",
        "artSha256": "f3a503dbdf034920420435335a82fa2634d5f07c87047a51054220a14af23aea"
      },
      "goose": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b0bfb16a5fac5fa017c6dfc82f4ee4cdb69140137568212098e0120c9d4d98b2",
        "artSha256": "71f145e6e1482f691f84e45fed08719c3736f10972430d72b43c2bf543796796"
      },
      "guitar": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0d2ab9a8a7a1f1825a73f682b13dc03e071efb5902da1b85182bb7a8c2fe4cb3",
        "artSha256": "314cea71cf7cf7a8f17c3484c3eb491c350ec0add14bf22c3384ad9614b3b4fb"
      },
      "hat": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2b81129a9aec04a1c7079b0ddba5857db8dd11a52777c00db11424b114aecdd9",
        "artSha256": "c127d7a06c992170e0e9268f351edcdc41e5f26c2c91a5afb78a59344733a37e"
      },
      "hen": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "54eb298bb2c42d6d587efd8135ecaa00032625c3a7d640e2006518e96386b9f4",
        "artSha256": "2314945b0ce3adb9f3c0cc8a3c9a074a8f7b52a83269be8fd82a4ae99476749f"
      },
      "horse": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "95408d7e39af50b1f7e3fbb51f8ecc1675222ccd923708a3a625b845251bf60a",
        "artSha256": "b55b39ed963d1bf043fd1666e9c605a0b4ed682cf3dd5c2b3ac5633006e7b1e3"
      },
      "hand": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ab8054057aa4c110d6c6e5fe93cf2ffbad058d06d56abee385a1abf5826034ea",
        "artSha256": "6b0eade63cd07a78dcea0b7a73b258e277fc7a7c30996756b928408c0f417fe2"
      },
      "hammer": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "447b32023b06f750bac9b2896752e5157eb918894d0b6d4030b40fcd55a38826",
        "artSha256": "2dd62e76833a516e7535304016ffb757a8028cb06a19bd678ab1cf0a5df42c7c"
      },
      "ink": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "980744fd091d3c2f3fb485a86438adbf85b98f347328e4c74f9910dcc557cc3f",
        "artSha256": "6f3276ef06c19dd7fe988d04f8307308f4a4734a9e3e2395427b93259b05b62f"
      },
      "insect": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "dc4d76aa7013c32a70faaf41be58dbea4d0248733a9f323902a9f35cda5c82b8",
        "artSha256": "34db801ca4697c5315bca0de8b04c2676118029b34e11ea2d242d9a0bf59b1d7"
      },
      "igloo": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4b2a01cbf96d76afad21ea3a0d63d005dee2991ea057b1d2c581c9a1365a62ce",
        "artSha256": "bd70c1453db3f2656eb8a194a4924b2e26fbc3ad5c657876907c453cc44dc87a"
      },
      "inchworm": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2072d89f77eb8ef774d9b8f5e3e923c5470ca844e87c76472c2f308ebac4b5dc",
        "artSha256": "03151e45fd19b76df0c4fefc7ea22fdd4f185a73034bcbfd7405ea81ac59e50e"
      },
      "invitation": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2aed8ce9f5cad0289f68fdab8062ec6d892e97451791348b6c1a75e8e38b37b2",
        "artSha256": "54b7b1ba2ea1ed54f3f33469eaefbaad821cbd9788ef74d310f7bf1887c94186"
      },
      "jar": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "64078065ceadb485a06923d869fa324d7978e147bc99016d78b0f6bc3cdc20d9",
        "artSha256": "321ad86c49262487222c9ae3ffe00c2045d5c2381713a740172c14095a56bb63"
      },
      "jam": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8dd3e5ad7c9912c9a9866c88fbe251d7bd0359843c28318de75c1ca86aa16d53",
        "artSha256": "bf36dcf9166d6f1d36465a0fc6f149e43d23416d0aa7a976e7ed4f479c694c72"
      },
      "jet": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "82c592cbd7872dd6a704951f9c8325e7dda78a47bf58805042ecf982341c1bf2",
        "artSha256": "f8371679f883357f6c8d6f0809eda1a016b394fb0ef7daa047d88ebc31de8a66"
      },
      "jug": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b224d35e7317e9f37b4a1f1a38021dbaf6ffe554ceea490525f64675c7b2bcae",
        "artSha256": "0d3087b661da6f07e792d212b1640e9bc3f29df59928f57384a8571b0f9ecf9d"
      },
      "jellyfish": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "42bcc61208e8ea191bca67594086eabf1d83c1c743a12f3a7e03eb9349c7d4fc",
        "artSha256": "48195275af0e5055e7dc84e020dc3ba3d9c1f39a8a3532e53475706840084cbc"
      },
      "kite": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "20c90fbe7a8480bb9f3624ebecf92f96912e84b25d5ae4a770942722485401b9",
        "artSha256": "ebe3f14df88fcb747d40d21929ae1a66b51ecda5dd109b2a5745c8d5ea99fe89"
      },
      "key": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7c2ce0421b047719a2be88be243a664b8da7ede59e9bf172efe2d964a912433d",
        "artSha256": "3269d8d335a9e2a188f9156d699397e76b903c6070187e8ed4f778c9a5377d72"
      },
      "king": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c43a511bcbcdc494d7410f6841d6840f1f5555f3b7f8da48d7eece0662f66879",
        "artSha256": "592c2b6077302b028ba4890be45afffc1a43f1cf61a1b463d84acaf2ac18fb73"
      },
      "kitten": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "dfe2387232e4bd57367aea37095732308285273bc156a5f7ae9b4e60f9991ba6",
        "artSha256": "7cc0ed3613b39daa87f5073215ecddf6d04f2efcaafe621852412faac56efe61"
      },
      "kangaroo": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "513a8a9cdc69d39cc0c3de500b06002ebcaf872ced024e13492df394e4b3f341",
        "artSha256": "72e5c6c8e0fa5a46d44dbb40c5a724cb3d1a8d55591fc33b6f2b108ba50b1d85"
      },
      "leaf": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "266a9fcb96e9c0cae1f79c61ddab9d935607add395198bc2952d7ee87bb580e3",
        "artSha256": "27a4116b3a788df41360554feed19d6a128ba5ba21f2e38d46fa153846a6e3ec"
      },
      "lamp": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "db18156b3a61961f3aafdadae43328c7197af4e6fad933495c354509e96b439c",
        "artSha256": "1eaa7e06e2ffe292a900fbed3a8726a3b6883093c1c495908cdff131386c5415"
      },
      "lion": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3d52e0f8b50005ad37b801834ce9fb62c0135ce835e484adedddfeaa1f972ae6",
        "artSha256": "5530d4f5bed239ad9b211df461b00e6b08209fd2e7cd7c8a10e2c3e5cc7c3e0a"
      },
      "lemon": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "998506150855a6803170b305e8a0805149092160738fa5783e48e2fdc3d3cff4",
        "artSha256": "ca475d9aacf11bec9df54664aef8a3085c97aa9c18ceef83c7fc73f5db72dcdf"
      },
      "ladder": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5af3c828a903fa2dc8320716fcedfb584579c352beb221c04fe5cf679e6e667d",
        "artSha256": "5eb5c70ca858ae55a2fbf749d156f341506351cbc44c60116a156aa39155a292"
      },
      "moon": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "90f7198efd148f084fd23ddda334752b898e6531781f6e7938eed603af132a3b",
        "artSha256": "04d06a44f517da599aa23de19f30adab816ee1f6a75894762c58abf6caded9b4"
      },
      "mat": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "bcf7fe66fdf7685e7bf4c1d0f26b8f4899eac84d51fff282e09c5fb5f51815e8",
        "artSha256": "c0893988535a8f31c9f4dd9ea46844fe3a8a992a7367d73bdb6195e4c8ba11c0"
      },
      "milk": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d91c902858ad0c8d1fcb9d94bce86c59dda50621c1126754d24423618dc8ce99",
        "artSha256": "f0334c820c11009cdac7451383cb58522522aa25b869a6bd14676545861b4457"
      },
      "mitten": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d2ee10879371585ee331eec2629706ac6c157f35bde46567ae6d93c77aa6b686",
        "artSha256": "d5b42764e4ae4003276061f79e48e43c4d076d02cc729b34d58668306510b28c"
      },
      "mouse": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d7f98f40326a6e54a0e396f344ec6d056d58606802f2b4cdbf73c82b098ffa9e",
        "artSha256": "177da5d0df533b5f025a2ec9db490a32aa3dae6c091632b8f9c385625eab5690"
      },
      "net": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8ce503639eed8484e727c52a30010f79fe1051a4d3ad3450c88ec0eecd8333d9",
        "artSha256": "faed430657f5732b973629ee51dc143e4fe406579cc76d2762187b397a8f836f"
      },
      "nose": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "def2a977f46bd5aa709004fa32adb4185c7baf7b54aefc765ebd45f753d370c0",
        "artSha256": "0b23b7a3d3c4c0c868540b0ed0af6c8266f24c3c668ca8f7936546200cb4e9d0"
      },
      "nest": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2b35e538990777e6235ac5cd7a2432933134cfe4078489463472a02681b48c3c",
        "artSha256": "4ab3ff77f38d4eb06b3cccbc4f5f934514e7e60930db3731039685c650bac2bb"
      },
      "needle": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7ef5b255138018c848abaf901e972c46b019a80b5ece49811cdc148614756240",
        "artSha256": "fc3a0321bd9f9ef36870b242f4ea6e27a6e33803b83440aaa524b0d82e8a9cde"
      },
      "nut": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e58c1b95b97b029b92092fc2e88dbe44e99a5c26f9508b737dda1a2a1d5c78ab",
        "artSha256": "1a5af72b32d9c0cac707666391e320eb8ae8e5448845e1968ad2895b1bd15d70"
      },
      "otter": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "abb4e34a98ff618d987135b0aa7f4174c13355e5c372dcad91c707f41c0c6ef3",
        "artSha256": "a30dbd37754aa3f551bcddfe52445e8f6f4d57558d183fb4748975fad3d95389"
      },
      "ox": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "fc674db50b8256f787afea77c25c35e961fd98a2a407f02602f3c512bcbc1430",
        "artSha256": "c95b2857345226ec5466d874a3fb5d0fe1a0058f7f6a47b1889596a41a0a1775"
      },
      "octopus": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a4a4d6bcf721dbe7e0139531b55855f1a21e9a509a07e294214486bb4e7b137c",
        "artSha256": "593db5c2f27783b98b7e3ea7806b4ccf40f9aaf14998fd7c894e799930a0dc93"
      },
      "olive": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5cc13b2e2dfc345ede30b0a359a90d6f48f1c5e6d200589be10eb938270702f0",
        "artSha256": "0409082a0fa9a701d0ee5b238bab700a5314be84eea533c4016165a6de5120d0"
      },
      "ostrich": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5ee8c68b7b3731eb4946909c17e5a211a0e1306d867340aa4b12a48b307386ce",
        "artSha256": "a7d14da70300c72f1bf0b532ef011a61bb42e90726d46c1820972ae07f6662f5"
      },
      "pig": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "513a1976933b91cc08f470d69d6692f74d7c584ab39f30058d470b0d84485c2b",
        "artSha256": "3ad5b6827ceee859ad2832ca18ff7d5f4db028548c0e7afde926d4e477d9f832"
      },
      "pen": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d0f8272a2d1dd64c68fca4077303645f35539fbe368de13e936a8559c0d081b0",
        "artSha256": "776dd8faea955372d89d38be6d6ec0335777aafefbb4ca334646ce257e4795d2"
      },
      "pan": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "adea78b50649611bf297378a2a3c9257930579ea0feb6b91ca47e025080859b3",
        "artSha256": "b98e3112ade2fda8d06052419913a9419d2e58f41aebd192d7a4bd4e4d044ec6"
      },
      "peach": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "93e6363518bb53e39f52dfbb177e3bbac917524a5580f0b1f3d496e9c29e2514",
        "artSha256": "dccd543f7678ea7d810f31d4e3b3a7cb6f60f8600ed3c0bd267c1d7dbb380376"
      },
      "pie": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "dda2b80942661a0685d2299918fbd7aeb1d8cb3ee1dd87814273596cf0860d3c",
        "artSha256": "a4d6dac5d6d6919b1d5b595378925bd8daa9263fa493d89c24cc6f259804b4bc"
      },
      "queen": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "1a158bac2478caa872e225286c204bdc58aff7507a08bbcb58bf0afd2e974329",
        "artSha256": "94bfefe3f8f6f0e14cd28682c49d1491fc8066df6b777312ec9581e16c077a28"
      },
      "quilt": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "48a82a0cd788d88266e08c005f309f9ecc88c7d5a59911687e7c84a9b10f4115",
        "artSha256": "7f216c5f5fb9fb761e66731ad7082811807f43c2a2c4a8231139828c9108ffc8"
      },
      "quail": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "814ad1e6d2b75a41855b13312bd64411c562c11225d60f2c83350091041a1d27",
        "artSha256": "324dcbf9cdc081f54cb7bc9b5e5d92190a28ebdb235ba4ba2e425510dfb7c22a"
      },
      "quarter": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "1330a917e8386b75f9ec09e99369c85ca319ec21350b21a88faf7d9b88e2b0e5",
        "artSha256": "34921b7dcd26e883f7e6ba6eeffead999d72b6cb0103d4d6ba4e37529e90db43"
      },
      "question-mark": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "684cedf93364a605efe529bd1c2f9f8413d4bcac1a42740f47403c5548606c9a",
        "artSha256": "6c04397856898404d52701f89d89da68115d6fd104a2a122cc15c8cac96d8f25"
      },
      "ring": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f53c32d9239d62eaed944e29b93db74b22dc16107835ddc1bfe882af4bce411e",
        "artSha256": "5e70db999168287fe9244b9c51206b3997e0a90c34934d70885f0a1ea3d8db5f"
      },
      "rope": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "71da4ebe8f2582125f1c9367d4cac2af9613047097aa9e1b12357183686c7a58",
        "artSha256": "3fd0fef53eaa146eac383456e13d321070f18dec1ba090180dd8aa9a3caf2a3e"
      },
      "rake": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "81a8adee05b7ed5b1bc4ed8335bd89b8efdfef340fd07c80c767bce32773d7f3",
        "artSha256": "dfa157e604059b94c63cb49fe991e59864e3933db6495faced9761181052b1ea"
      },
      "rabbit": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2d2127506ea79e0b4b285ab2919f9f71fe9fe7c266d1d042fafa8bce3f87bd6f",
        "artSha256": "3a32c9b7bd8c75807830be0d38038fb9458649424691d189679741801911b8cf"
      },
      "rainbow": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5882cee230600ce2d84e9ea5d9c01ecf607248a7e4f04197d65935d0fa18ed2d",
        "artSha256": "275fdcf2569e8da574d22dd8c11cca858476d6cb1a0169e56606bc4fcee6690d"
      },
      "sun": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "28ab4b816b64a6ccd0ab6c18e24fec02230750370b0a46e10b6f433b36c93b23",
        "artSha256": "801b651d8a6cbe05277912e0bebdcd13c792f4b509f2a39ad1ba1ab012a9411e"
      },
      "sock": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c3145d8571d71505215c254bc784d29c83e9aa5c5840fd69195662f4da86d5ce",
        "artSha256": "8f08528f42b9eab70774a9a503db7adaa875a51a17a36bd24b53414ff1c9a72f"
      },
      "soap": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "32ca6a2d6ec948b4a33db6346aa694d9e671edd433b42cfc64929ac8bbd74f51",
        "artSha256": "15172badf70c4280c42f7ec93b2eb485fe369215f1adcdeb8bbcebc37f9a1270"
      },
      "sand": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5f6042c55f5f7d24d8497c6787be2c374f1f8b28862f4a36500cc2b83cbe1304",
        "artSha256": "cac8ca820ac58edb22c68ba264e52188930df113b9c6514024ac0340bea39203"
      },
      "seal": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f6f86f0559a728f1f22b7f8409bbd943a4971bfebe4e565de7e930a00d822a55",
        "artSha256": "2ad8cc2737feb21edbefaf0c34a1709bcf8d25010bdc25cea2475a3a6a1e86a8"
      },
      "top": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "1f7bf6d25718b888092ff91f8b77bde046f6c894e3982e98a75c06a7c81492bf",
        "artSha256": "4a8acf0f988914953df39fc995130bf28b659e55c9d0c08b53b57b9fd26f0189"
      },
      "tub": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c79c5dee6758e3a779865953511850d151d050ac16df0978b8ac28023bdc7a55",
        "artSha256": "ced2e273504a9d83156ac51ef240d15661174de36468daccbc4b07c27c219f0b"
      },
      "tent": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0c00777ae178542219787f841fb33f3d64c904459db544a553a278a70d6c5185",
        "artSha256": "e0d75a5ed198dac69191aed7e285eb338153e6b63f936d5bbc9708c108804f02"
      },
      "tiger": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4974b7ac2cb8a4df8ec4d25cc89344b2535e707374c088ba3af9bac0c17fe59d",
        "artSha256": "f04edbb309712e29bdbb7bc13f01648bba8043bea89c5d4f08adbd53d8dd0cfd"
      },
      "towel": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f083d8e47acd2a064ec62f5e73a5546996903e760dcfb44530adcdb4600190d2",
        "artSha256": "dd20f4193be0614f0ea2abeb20c032b71ed768ccc1dadb0f6adf0cccb5d03e7b"
      },
      "up": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f07d9692dd57f28ac700f5d1f80e91cd396bbbd00168eb1cf7cd26d3421daa89",
        "artSha256": "4732231f9d93c60a0d24c5fd5312117337fd27df28e1f75993d552b9af612993"
      },
      "umbrella": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6343c5f07e0a0ac3e89e26e9c68c013b158d45a3ecc79461e79e24913e3e9793",
        "artSha256": "4df683e653abaad90e8293f77ee5936cf8d4f61e0c51ba1a02abf5c6e12d700b"
      },
      "underwear": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cf8bb1da85a6d51268c09bfa58a709509fd0ccd73d33cb1fcdef5ac0ef81db2e",
        "artSha256": "35fcdf5f67d7a70c8f57b95ec2cf3b2dfaa13f4aeff965aee9eb8a877207ba7b"
      },
      "umpire": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f3a28facdf5d6d1339976a592220c7c218e65dc3deab40d612489e17d285d4bd",
        "artSha256": "75bf4a4a292683c2f581d6af8d52f8e552808e256460710c388982e2f23dfb63"
      },
      "upside-down": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "bd7bfc29b2593c3da3addc5e1a3a1b481f6ba4ab765cdd210c808261bc7b476c",
        "artSha256": "ef06632c49514b14778da71c89341395db9ddd7d9e772de8e193b02811bbd853"
      },
      "van": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "db23a9bbe02f46cbd616c00a730c1febe121c7f90442cc6ecb3d3b29d763b2b1",
        "artSha256": "b16add9e4aa5ab426b98d4b0570807fed21b5e40054c61105d98a49901e572a0"
      },
      "vest": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "86c6a20f8239d1cc38203b4eccff72abc94eda783b86596a12c793ba06c8c621",
        "artSha256": "00928567f418a408686fdf22717ef4d8ed8df7895fd1d87c9ae85ce554d3d0d4"
      },
      "vase": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0a55cfc78a458a9b9786aff043f2a0e8b096d826b805e6c2397d361a90ca9013",
        "artSha256": "e8f3530978bfed8253f63a6d4c5435895af407794d5b9ae63939ad6a881e80a0"
      },
      "vine": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "55ae3bea157b9f524b7fecae4f2578386ee9d238976db6bae653e3c4bccfe0e8",
        "artSha256": "5694e3be2537ed8c1d229822c033ed70749e4f98ce04c950d5b3a18351d280dc"
      },
      "violin": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ffc435860ac54c91b9dbf0137f609ba4df51928850243109b983ba64406df828",
        "artSha256": "2c3f536f61cd775b228678405c228828fb4736a48cad7c6e85eced71687a3a09"
      },
      "web": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e6787a2059502ecb638fecfa99808ce533273b55f41b97d9d1c5cbf306e1425e",
        "artSha256": "8a09583d41a5e0842c1be8fdceecfd8096a36acbfb7f4eb951d4e8af0dd8050b"
      },
      "window": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "84c34c0652bc25b0ea7af86c889c5b9ced44802267bbc7c03af5bda28c483ecc",
        "artSha256": "72c3220effb72d60ea710ab846fb53141129d9855d73fcb4aa1b5b05f14efe16"
      },
      "wagon": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e7b45379b75736322b7208d256027cea87c31a0e1cf76c60e4bfec404ec0a2e7",
        "artSha256": "ff38c7d0dde8712dceb1b105bb7719ed2b5403aedc41714c377e73670abc8b0e"
      },
      "wolf": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "77dfdd58688ccc1db0994c693f17bc01017180a619c0558a27d7ef2a873c9101",
        "artSha256": "e91324cee4f09194eed4862572f970a5fcc50cf2573c5eb841a6772f28f93d62"
      },
      "wave": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ee76651f0fed7ba648bd5da401d593c40e6558754d331b5e8764485772e4916d",
        "artSha256": "c749744e411cc1ac1055e0f806734411059f64082c1ec9ef62af6f95e2e1b3ef"
      },
      "x-ray": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a955bb57dca07606216fd996988b58b9017a8f1af821c5f9d179a7565ec1a09e",
        "artSha256": "5822c359aa442128b449b3875ae73ebab4c88e1c1c186913bfde91d54f57a316"
      },
      "xylophone": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0ae8d02dc744b024e74824b5af12c7817a017209cafdd1e3640ad122b822d086",
        "artSha256": "eb1a4f200c8cb3030ec8daf9c1a9abbe3a66245698284a9f1412ad904d2f265b"
      },
      "yarn": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7566bf67a9bda975fa78606737a87fdc48f94d15f967ede70c81667e96042c5e",
        "artSha256": "91d7af93fca9fec424812dd2ab8f83398f277749ebacbde56699c5f2dbca696f"
      },
      "yak": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7fc664254cf09876210ad0902e814f7d82171014bee8e7823266f755c3055cb9",
        "artSha256": "67fdea472a097ce60d24225144ebf5633865f539ee37401a1de36db33898cd97"
      },
      "yo-yo": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e6eda09e411331be237c954d24d323b74264191c7da75693a6a7aa5b783057b2",
        "artSha256": "80648899a4b974f06a1b60f239566ceefc166e9a305d3a31f91ad26d57dd2025"
      },
      "yogurt": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "588db50f1aba1e3d25b54649e98f6bf196b0290ac0ecf318d90c51c27af50bab",
        "artSha256": "9baf1c3405a99351998feea17158c0b1aadb5a5e5c6a6d5fe345c951f1fe4209"
      },
      "yawn": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f9fa4151c119bb8efba91533e328cc4039bd060f646bb572121abd043b043073",
        "artSha256": "fcfaccc3269a1af964444659f685ea11dbee3eb4589de3e54482e9acd3cb0234"
      },
      "zoo": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "92463d4592516991c0cb32c7da507817433716f5313536bc774aa68250bff2d7",
        "artSha256": "119c88a2f115c073f4e2cf612c766acfe9bb9a194879ed0cc87c9af446fb5adf"
      },
      "zebra": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8a8007bce41f2dbd320883f80c3fb2624d71a4e71910f8b66e1aff3b31da5dce",
        "artSha256": "fa1852166e6add5dd27e6ef4135fb5cf6e022cbe1567647faf9952ffb560c9c4"
      },
      "zipper": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d77748189546b55e4e90d6c8d144dcd818794dbcf61d6e068dd8d8bbe88a7f08",
        "artSha256": "48b5a3112f240e4816687548876f0f8cb6b06c370ec9f93a66b1a6be604117b2"
      },
      "zero": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a0d5653409039241a4732f5161ccac7027023187c83c694117460f5eb2f10772",
        "artSha256": "a20e215d09ffec9c9944e94c779caa766cc30b13c1bce1225499756288356ab6"
      },
      "zucchini": {
        "version": 3,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "18c6a5584181cd48155f8c4c9ed97f6b7eb0097fd3ff4618769fe15f2b456403",
        "artSha256": "4fa3c95d6c8d4014421f0b65072677e6951f68167f23e02fac7e5742e9ca849b"
      }
    },
    "letters": {
      "A": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7d8caf317f60e79a71104b3938da259bbb070184f66bd2b4d5da25777826d1d5"
      },
      "B": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "fecdee7ae08cb70f7b6f5fb2a99edc71721b9675376daf606bdd37e21f6e652c"
      },
      "C": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "eca7a9dd1c2619c77a8bc3297d93c598902976be97b24b6ad02c28366c803fe9"
      },
      "D": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "711c53500f5dac14544bfa018ad91ae34bb3685692ad7faf871cfd4cc32d92a6"
      },
      "E": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b6df312a52d67561deed4f5c396358cfe76352b26528d75347aad412d31df533"
      },
      "F": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "225ce0230768a5625eeb3fa6149f5cd687aabd07ebae062462f0274882094061"
      },
      "G": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f65f482f92b28f3256dbcb54bd02c33e89d11eda594bf62d1b8a3cb616db56f0"
      },
      "H": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "fb228015959ae58fc57a063d1e66945806288f0548c382ba4fc8d1d3dc391412"
      },
      "I": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "548a26ee6e4b5646c4257f73c6e8355428b68c31b29a30594e8c042aff55dfe3"
      },
      "J": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4804326ff3dbd30de44e286c90fe704dc647a9a046bea7d85b5ca29b1bab889a"
      },
      "K": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cdb4f16a9c9d915471edac06b846e03ed7e29913a8c14cd33d40ffe0c4080fe3"
      },
      "L": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "68f1f493a678162b9bc364fb5424f837a061e56a2b6fb7ad26ddbfd73ffbce09"
      },
      "M": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3ae6f0fe0f37d79d9641108409738797ed3f1a99c507a0fae2c38daf9df3af29"
      },
      "N": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "884b484160d6c15447bf8c0b0e386c634c22e48a03a92de531a0a01b52aac589"
      },
      "O": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "691090e6c8d1d2947197a797349380ca13d62b6faa0c0a8848246075051df05f"
      },
      "P": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "87a1b4a4d1c1c81558935a88aafd9da3bfeeafb3112dccf8c7bd8f9d41bfa1bb"
      },
      "Q": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "43c9a23154b1b0bee318e064d9fd7a5d3b08bfe5ab7f217e3c6bdc720186b557"
      },
      "R": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c65e9e4978931bd5262f6f9f49c103bcc06ebd7263995486b2a6a181224abeac"
      },
      "S": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8c3bc7e3de56c83ca8833607ccba5c6b4cdc0708dcaef6608dcc8c6d65d8d967"
      },
      "T": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "262cb80237914f63c50adffbdb0c58f2c475ae7155343950da1bdfcac4dc22c8"
      },
      "U": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7e10339991a0753e33e4386209d0e668686b8ced4567cddbe406a7d0548c0d52"
      },
      "V": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a974f514cbb4b3bb84f2c24599f2c6f4718ca87b428c685fdc392381b311de86"
      },
      "W": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ca6222f06b097395aa877c09dd0809177ba3377bf214bbce79a7529f6a75d14a"
      },
      "X": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "56ee79203dfeddb31c500560e7e54aa1a110f0c16b685aa9c191d5161bdd2beb"
      },
      "Y": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2eed4d4770b5770cd90667f4418b01222414479d75eb467e7045fc9f1d3492dd"
      },
      "Z": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "19884c6dcc30df248cffff6b360fa14bc9aa0460f923493c81d30c8e85243e53"
      }
    }
  };
  if (typeof module === "object" && module.exports) module.exports = approvals;
  else root.SoundHuntApprovals = approvals;
})(globalThis);
