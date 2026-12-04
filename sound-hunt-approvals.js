(function (root) {
  "use strict";
  // Release reviewers add the version, review record and exact asset digests
  // after reviewing the picture and spoken name together, or the letter cue.
  const approvals = {
    "words": {
      "ant": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ae480c11059bc64634a8a16e151387b8e8b68a000c1a729a94f7c4ff43845e16",
        "artSha256": "25b7863bd2be14c5e28cfbe3ba673349c2756e0cbe9a348449a1fdd13449e66a"
      },
      "apple": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "372953f0e69d0af7208522276c6a005a2aae3601e00764d7a3c73f65c962c466",
        "artSha256": "668092247bcea3e66deeeb78d979025f956af712f941dec316db9da2847a4a72"
      },
      "ax": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cef7631d6bb4917637ecd900be920e4d67fa1f9de4099f1d65215ab6a47f7568",
        "artSha256": "12bd34197d8af87d0a72f6436f0740729a81685aeb2d0dc4069cb7e6acbc7397"
      },
      "alligator": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "aa313212ca51cb7628c8d1e7d0fd967aafc6d47b8f0b651e5256c1ce6e545a39",
        "artSha256": "95345ae134e785c110df161fcdfbb4ba9ef2c6011bc3c86f05321a3b77ddd0c5"
      },
      "astronaut": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4f767a6a82c30a024c10e478452bb16eed8652a95772b4799340bf764050c0f9",
        "artSha256": "9d40316193cb0c9a9ced8a50f66f48b2b71030601f9b64711dd3d565d9e39d2a"
      },
      "ball": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "1058b79473460d8f52a2192783b283949ccc857a0739b6ccb737c5aa58d51bb9",
        "artSha256": "b2401df4946516cb604b858bc0aa938b9127a295a0911a700aa88247fa13e5d3"
      },
      "bear": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c56895b6bb2d39f2b971d034e01fd19544b2ce8f6d3b589d19f2655dddb01795",
        "artSha256": "530937c3b7a5c2ffbf42e78d04fab5a5fef6030065c641f6d82f1dd6e2a92bcf"
      },
      "boat": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "16f6d8408f5c135a57f67ee86c6455df74bc869cc20ad65eefb58702a8e38dac",
        "artSha256": "e78c3cfde3fbb62aca9f6989608634a2b13a77e00a8eafeab946d183676c6f34"
      },
      "banana": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "722b8e1407244483d2acd33f354263a589a6d63043057ec1ae15c3f391d2c445",
        "artSha256": "d1fcfb09228578ddded019792732802067d44858eb535f43e49cd0f635dfaf5a"
      },
      "bed": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e138e7cc9abcd0430ca3dc08663af3cc97a68413cdf28b3ba91442a2514d915b",
        "artSha256": "87ee7606e5742701bf65fcca8bae7eb7480b67d32a303e7cf2e547adc8b35595"
      },
      "cup": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "186838e21a0d69a75ed3058459be65d74e5a1d2423527c616cf9fa25bf508f95",
        "artSha256": "f66a8e88d156f58123438d5c5212eb8e68b192b05bb79b00ce51bd6e9a58ec3f"
      },
      "cat": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c09e0f0c4d6ac4627ed0226f397c90dc458f5852e7078cdce4f347fc2bcac660",
        "artSha256": "76c2e92d856893445d0e007f7f5ff63a9ef3e281548092324e1c8d96061ab805"
      },
      "cow": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "410bd83e60f5c598245052e328e74136524aa8cfc25f3c096b1038981b74f8fa",
        "artSha256": "cf2716a6bbe88546a2520a9eb4379eb17b86044508f525f13652b07740673c25"
      },
      "crab": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "90e33a16ebde83b5e656ce1c070b079da7f3fadb41706dbbc7a00b006cd3c097",
        "artSha256": "7b63f355d4821c7dc641d332ccce9b4194260831b43b791ec6161aacedf8e56c"
      },
      "cake": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "93703c03b7a1be020fa7f889668e345362a688ef418c53eeb0bd119057774c36",
        "artSha256": "759a3b3ce54ef5ac2c3042c5ba36a7be47a159267e7c64e8b3ddd3cc879116b1"
      },
      "dog": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f67a419633ac9710a8d488a73abaed2a86c89e69b8219d3807f3827914011cf4",
        "artSha256": "754feaba8ab1f92e1ea1b9a4c2e8e83cf209562a081b4bd24d1c701c67c2ad8c"
      },
      "duck": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d8abb0f8cfb5a22a6659806b3e9040d0d26280778306a09a5a4e30aad2141fde",
        "artSha256": "34fb334ad667b91e8b60b61d900ef3fc6deb5575541fd8ecf9c34ac1fe4826d8"
      },
      "drum": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e5d8e48be7b85878d7536577daf194efd23ace005e983a057d997742d303efb5",
        "artSha256": "f731c801e780b5307dd60606cea15961a9ef8a38e1502d3c6956ae6281391d8c"
      },
      "doll": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "be9a3ad1d5f63e6aa16c6970124e3f840c21e16d85d2a9debcdc59b09f36679e",
        "artSha256": "0b103313521fb4b0db7f852837a7593f1eddc8fc910774ca8dcc36ced1d9e031"
      },
      "desk": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4edf8a57ee4ba4901659e144a89fa8ae0abde1c30ccfca9de7dfd72fe62d891f",
        "artSha256": "10038cd10aafe92b907523632d08748f47a3da2327eba9ec7f708fccc5e60a06"
      },
      "egg": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6e6e714e1b95d85ad31eb594eb6d28c4069d5e670e139755d5ca4af5c98acd49",
        "artSha256": "987ef459d617fa73f2b812db5da79edc0c1bc8eec71b0ac1327b419064ff5fa3"
      },
      "elbow": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5cf765fb8b15993cb5810777853f32f1c448ac6a1bd3e72c579214340ab3499e",
        "artSha256": "1801e6c64f40c5c8e336aef1100ef4db45da3bed6eaebbb730080b6dc7bfaff9"
      },
      "elephant": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6daac36cdfd0c7693090e09dcca29b958d72bed369be1ad261fb5bc687234b9c",
        "artSha256": "4e5d0e2a6eff8f7b70a08c7de810d2a5a847e341bf7c4eedbfd866b85418e8c5"
      },
      "elf": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "468f29d8c6c658f83a0ffc37a3cefeacccb44ffece83c33046ef49de9ac515d2",
        "artSha256": "124422137ae8f2547413f81253bd9c9025e011febd83db354d8810082ac2f551"
      },
      "engine": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a7f6c2222304d2710a80345f83e9c3e39c10552a154e8ea859593da6394057ae",
        "artSha256": "924e5c8c70bbad2d5b2f423a7f0c0620026f24d8b0924b5fcc9127e937bd291c"
      },
      "fish": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5682f1e5ae1866d4b31368b521798d35a278dc65c83f02d1ec912cfcc04dde11",
        "artSha256": "aa6a53e358e1973b91e8262a3561b6fafe74fccfbfe81f3d3ed7b5340bc31b41"
      },
      "fan": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "08a39d082129bb04ddf8b3b3b6c644b11ccf3419f1ee29e56df2415c62c1734a",
        "artSha256": "97e8ecd2bf7fda130bedce2cbbdef1850e42be8dbaa476e99b25fca3dc3f78f1"
      },
      "fork": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "7f21ad109958e07c768ad5aaa6c0597e46fdb2da85fe0b7f6c6deb76089e4d99",
        "artSha256": "84810e194e300caa2da43df5019ba657aacf33e4e040c4415b8481a30b4022a8"
      },
      "feet": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c8422aafc793c5fd03ce3c766373c0bc3b81f4841ba7a66893f64acb800e430d",
        "artSha256": "55588362a732a6fbe291086e898b3c430a3cef3d6ff09b5de17951020222c8df"
      },
      "feather": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "36eaefe090280ae2420b7e623a6a86b8c222fb1533e1b4ec2656e118fa176d3e",
        "artSha256": "8599c5af349809fe33f7b16f55b00d00901242ba561069d5fc0083597f5a42f3"
      },
      "goat": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "690f6aef38a9cb756e525a3dc2e7eb8874cc2c73e6d72c29958ce6c7a5f13f9b",
        "artSha256": "ec14062e3946f989817f33d0a90558e183d2d5654faeb26f97345116e5836eaa"
      },
      "gate": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b1c2484592a79542fd71104c0987135846425d19aac6a4795e9356cb31c75132",
        "artSha256": "33653eb23f47cf33f54e37d87460e6e3f9b8c5b1403b98d413c52867d956c38e"
      },
      "gum": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2b496eb1c2ff9d3694ac6ba185c0ac7712c8caf04d02cbb0d3251bb0f0f624d8",
        "artSha256": "f3a503dbdf034920420435335a82fa2634d5f07c87047a51054220a14af23aea"
      },
      "goose": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "95478b1a3e9ae1892d93663b83b3075c6f661c5523131aa4f59f7d993b33dc5d",
        "artSha256": "71f145e6e1482f691f84e45fed08719c3736f10972430d72b43c2bf543796796"
      },
      "guitar": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "153728aa35daae404c46056fd0a522ebbf9954bb2704ef05591e6fa0b8be56b4",
        "artSha256": "314cea71cf7cf7a8f17c3484c3eb491c350ec0add14bf22c3384ad9614b3b4fb"
      },
      "hat": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "95d27c2c16b8149a6ee78f750d985ff08c267a9c9d2287d58b9a6ddc7e7eda0b",
        "artSha256": "c127d7a06c992170e0e9268f351edcdc41e5f26c2c91a5afb78a59344733a37e"
      },
      "hen": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "96933a53fc6cee55d90ef34a403b326f6bee021980160bfbf3d27e9511e6cac9",
        "artSha256": "2314945b0ce3adb9f3c0cc8a3c9a074a8f7b52a83269be8fd82a4ae99476749f"
      },
      "horse": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "00820a5925445def0ec98f25eb78f70245e980d6a9d3f1d1c21b05ad0fb05774",
        "artSha256": "b55b39ed963d1bf043fd1666e9c605a0b4ed682cf3dd5c2b3ac5633006e7b1e3"
      },
      "hand": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "01f6c94df69e7cb710fb15ba5e02cd6d32eb8b0d5e905de3d5d30c6f094700cf",
        "artSha256": "6b0eade63cd07a78dcea0b7a73b258e277fc7a7c30996756b928408c0f417fe2"
      },
      "hammer": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5820eb5b73201c654c36acb6b10cbed31ea759b0a8e7712cceab25885bb2e0d4",
        "artSha256": "2dd62e76833a516e7535304016ffb757a8028cb06a19bd678ab1cf0a5df42c7c"
      },
      "ink": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ffb2f400c31982eb7557e97fc89d0c161174dae1757948dba36c155f7ca294ba",
        "artSha256": "6f3276ef06c19dd7fe988d04f8307308f4a4734a9e3e2395427b93259b05b62f"
      },
      "insect": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6ef25a8c4393945c30ff501e0f89f52077a50bc52fc27c4ec72da4ad0922f9bc",
        "artSha256": "34db801ca4697c5315bca0de8b04c2676118029b34e11ea2d242d9a0bf59b1d7"
      },
      "igloo": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e214ec8e919e1b01d7b05172c3ae685afae8315c975574c706b63814efe2755e",
        "artSha256": "bd70c1453db3f2656eb8a194a4924b2e26fbc3ad5c657876907c453cc44dc87a"
      },
      "inchworm": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f5db93228492d6e21a2ebf201232c0999cc1e3c9ec4cd7269d695f81a3f10353",
        "artSha256": "03151e45fd19b76df0c4fefc7ea22fdd4f185a73034bcbfd7405ea81ac59e50e"
      },
      "invitation": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "fa9dbaf00d5dfa847c65004f4178fb00b970de2989b2d82d037d10dbc76b5f70",
        "artSha256": "54b7b1ba2ea1ed54f3f33469eaefbaad821cbd9788ef74d310f7bf1887c94186"
      },
      "jar": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "399f7b838b290f0df90ab2e74e35fb145debf86e77abac5f39afdc3328f393dc",
        "artSha256": "321ad86c49262487222c9ae3ffe00c2045d5c2381713a740172c14095a56bb63"
      },
      "jam": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "97387c46a6f677e6896160df86946fcb2a0f915406f2c78d1dfcb02f2d9ef1a4",
        "artSha256": "bf36dcf9166d6f1d36465a0fc6f149e43d23416d0aa7a976e7ed4f479c694c72"
      },
      "jet": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d7e87e06c5380e7f7c427403c63aa54322018cbd350cfcf71fc0c9c719c3b7d1",
        "artSha256": "f8371679f883357f6c8d6f0809eda1a016b394fb0ef7daa047d88ebc31de8a66"
      },
      "jug": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "9cbb9226a3c402dd31a60b2849a152cda1ee6fddd702c9a3601ef210bff4e2d6",
        "artSha256": "0d3087b661da6f07e792d212b1640e9bc3f29df59928f57384a8571b0f9ecf9d"
      },
      "jellyfish": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "fdbfdc29643fcb937bd0f499a92e0d8ccd749d0621dc159294ab16063f93d469",
        "artSha256": "48195275af0e5055e7dc84e020dc3ba3d9c1f39a8a3532e53475706840084cbc"
      },
      "kite": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8ed42446978b39f5726835fc0f6a55e243c96fb42cd2b4a800557e0b3f92b43e",
        "artSha256": "ebe3f14df88fcb747d40d21929ae1a66b51ecda5dd109b2a5745c8d5ea99fe89"
      },
      "key": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e068d8f244e84501c9d6f6140a310544860a6f50e67d4bcfecc3541a168cf1a0",
        "artSha256": "3269d8d335a9e2a188f9156d699397e76b903c6070187e8ed4f778c9a5377d72"
      },
      "king": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "23cb334ebf64910833a60d87a97b7ec3d58b50ba29a27c4ccc5e9f638d6310ce",
        "artSha256": "592c2b6077302b028ba4890be45afffc1a43f1cf61a1b463d84acaf2ac18fb73"
      },
      "kitten": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4b00edfc8b5f4682f660ccd96f32bd7d032fecbcb1e7c0447918365cf67ee70c",
        "artSha256": "7cc0ed3613b39daa87f5073215ecddf6d04f2efcaafe621852412faac56efe61"
      },
      "kangaroo": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "861e457d2f1fa1dedc54c1abe937c6706c088fba36f5773a02b2fb235efdb1ee",
        "artSha256": "72e5c6c8e0fa5a46d44dbb40c5a724cb3d1a8d55591fc33b6f2b108ba50b1d85"
      },
      "leaf": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0be8d794f1c816a1a4c64cbe001aaa1231a2cf07546bc6c0bc1af83c9c857a99",
        "artSha256": "27a4116b3a788df41360554feed19d6a128ba5ba21f2e38d46fa153846a6e3ec"
      },
      "lamp": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cca5025c1ead5608f88b7ef4df948a8cb1aff158ccad983f87a6967621b7d92b",
        "artSha256": "1eaa7e06e2ffe292a900fbed3a8726a3b6883093c1c495908cdff131386c5415"
      },
      "lion": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3fa244faae299f87ab51eecf4bce35a9ebc34ee182ae1a07885c544e260ebae6",
        "artSha256": "5530d4f5bed239ad9b211df461b00e6b08209fd2e7cd7c8a10e2c3e5cc7c3e0a"
      },
      "lemon": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a85e7292fccb2659340ad65294ada48d263ff865b4432c29d1e54190542a0f9d",
        "artSha256": "ca475d9aacf11bec9df54664aef8a3085c97aa9c18ceef83c7fc73f5db72dcdf"
      },
      "ladder": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "14a918059fb49088a36a755f7a342fd76c39cc85161e434bca8459d883cd3d09",
        "artSha256": "5eb5c70ca858ae55a2fbf749d156f341506351cbc44c60116a156aa39155a292"
      },
      "moon": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e25805550b9fc38f9861dda9bfdb2d77cd76a76e087f1d6bef54daa240341186",
        "artSha256": "04d06a44f517da599aa23de19f30adab816ee1f6a75894762c58abf6caded9b4"
      },
      "mat": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "9265a71211338130211359771c0227af4a5ac2c9635ad37c5ef2548f87c3fa66",
        "artSha256": "c0893988535a8f31c9f4dd9ea46844fe3a8a992a7367d73bdb6195e4c8ba11c0"
      },
      "milk": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cb1aaf0fa14a817cb24b78c80d83a1c0137fdc404dbda5574c2cbd1d266767db",
        "artSha256": "f0334c820c11009cdac7451383cb58522522aa25b869a6bd14676545861b4457"
      },
      "mitten": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0dab9ba9dd060219a9ae0cd018abd140e9fe9c98e647320b31a8aa0a75c6fa4c",
        "artSha256": "d5b42764e4ae4003276061f79e48e43c4d076d02cc729b34d58668306510b28c"
      },
      "mouse": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "29017cf21a0244beefd97a70fa34d9fa4be5ea0543529abf26e72ab0daf6f5e6",
        "artSha256": "177da5d0df533b5f025a2ec9db490a32aa3dae6c091632b8f9c385625eab5690"
      },
      "net": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4b2b76b3e9d80b7e6b6851501f2873243e5d1f3288d1c1457b42c7146a63077c",
        "artSha256": "faed430657f5732b973629ee51dc143e4fe406579cc76d2762187b397a8f836f"
      },
      "nose": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "52dd6a96e18fa169c700e0d74b4bbdbdea6cd6d958871e7ca076657d7fb17720",
        "artSha256": "0b23b7a3d3c4c0c868540b0ed0af6c8266f24c3c668ca8f7936546200cb4e9d0"
      },
      "nest": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "612d317f4fc4e7cf322672a025cc2441f8029a22e210d757abb9f8ca824c6498",
        "artSha256": "4ab3ff77f38d4eb06b3cccbc4f5f934514e7e60930db3731039685c650bac2bb"
      },
      "needle": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6daa99857324006b015fc1eef646fa53d6f46d7d75d4048e777ce54521c32954",
        "artSha256": "fc3a0321bd9f9ef36870b242f4ea6e27a6e33803b83440aaa524b0d82e8a9cde"
      },
      "nut": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8b0bc3561c637eeac0b23c4d8c59529f1e6621e54ae93acf5de33138a3dab5a1",
        "artSha256": "1a5af72b32d9c0cac707666391e320eb8ae8e5448845e1968ad2895b1bd15d70"
      },
      "otter": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "309d68d8fa69fead63e428e4a8c7f7f29f751de9db8639e96678b1a38e9c83aa",
        "artSha256": "a30dbd37754aa3f551bcddfe52445e8f6f4d57558d183fb4748975fad3d95389"
      },
      "ox": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3a152ba3295c118dd67bc43e074f15d6c8b3ce15526b996f129c9f7f91bf0d08",
        "artSha256": "c95b2857345226ec5466d874a3fb5d0fe1a0058f7f6a47b1889596a41a0a1775"
      },
      "octopus": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0077067d4d7e0906952188cde1fb755191ec64fecd5b9f6e90dfa7368cdd8c6c",
        "artSha256": "593db5c2f27783b98b7e3ea7806b4ccf40f9aaf14998fd7c894e799930a0dc93"
      },
      "olive": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f6bfeacfd3068b8ea57dfd765d5bc0e2f39ad51d63326805c2cb70382874c147",
        "artSha256": "0409082a0fa9a701d0ee5b238bab700a5314be84eea533c4016165a6de5120d0"
      },
      "ostrich": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4351234106d13981efd23fba8408dea7ab24fc7f1fb65303cf25a014760e51c8",
        "artSha256": "a7d14da70300c72f1bf0b532ef011a61bb42e90726d46c1820972ae07f6662f5"
      },
      "pig": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "f1f347abcc70e23e8356e99a07375c6056921e1621de370296406d3bbdfbd1fd",
        "artSha256": "3ad5b6827ceee859ad2832ca18ff7d5f4db028548c0e7afde926d4e477d9f832"
      },
      "pen": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8654d5c8ac524b14ed3ad67aa9a1e389802103d75d3b20d07bd32169e73b6174",
        "artSha256": "776dd8faea955372d89d38be6d6ec0335777aafefbb4ca334646ce257e4795d2"
      },
      "pan": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "bb8fb43aad44cc0081f8cfdd97d531f118c5a5d5b3a5cb0c1f185b0be5923c15",
        "artSha256": "b98e3112ade2fda8d06052419913a9419d2e58f41aebd192d7a4bd4e4d044ec6"
      },
      "peach": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "abea498ca9938c46bf053c02015ec5cb64ca0f44b49cd4b4c0e39a11fbc85fc0",
        "artSha256": "dccd543f7678ea7d810f31d4e3b3a7cb6f60f8600ed3c0bd267c1d7dbb380376"
      },
      "pie": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ac8b51af3e3099580b532aecd343f6178c2115ba21a2ca9868008dc4028dc4a2",
        "artSha256": "a4d6dac5d6d6919b1d5b595378925bd8daa9263fa493d89c24cc6f259804b4bc"
      },
      "queen": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5274697c337aaa6a6797aaf5e71438fe71342aada74a7f3f0b9c90291f2ca3e2",
        "artSha256": "94bfefe3f8f6f0e14cd28682c49d1491fc8066df6b777312ec9581e16c077a28"
      },
      "quilt": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3f19bf0173268b6569bbeb373243b274d5cb34a5596a0fa222ae56d3a67c7bb0",
        "artSha256": "7f216c5f5fb9fb761e66731ad7082811807f43c2a2c4a8231139828c9108ffc8"
      },
      "quail": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4609fd096e719461dcde959401467f29b9496958cf916bac58aa4acc96054526",
        "artSha256": "324dcbf9cdc081f54cb7bc9b5e5d92190a28ebdb235ba4ba2e425510dfb7c22a"
      },
      "quarter": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c456789e9b1002a098f64fcef2b9ced1f58750bb3761b81a1403550cf08b106a",
        "artSha256": "34921b7dcd26e883f7e6ba6eeffead999d72b6cb0103d4d6ba4e37529e90db43"
      },
      "question-mark": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "28fc3817f661a90cf93924298f13f271a7091b0ba8dbbc4ef97c3db392d223c5",
        "artSha256": "6c04397856898404d52701f89d89da68115d6fd104a2a122cc15c8cac96d8f25"
      },
      "ring": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "554d42571c4049e91997dbb4bbbd3c4e25623b33bb009776aa71f081e93fdf52",
        "artSha256": "5e70db999168287fe9244b9c51206b3997e0a90c34934d70885f0a1ea3d8db5f"
      },
      "rope": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a8623c5ff328988fa2ebf5d37f815008fccf8b5e9bf3089ecfe8b702353fe867",
        "artSha256": "3fd0fef53eaa146eac383456e13d321070f18dec1ba090180dd8aa9a3caf2a3e"
      },
      "rake": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "630a3af41ae46bac8e1feeaf249fb2d41f77fddd9126669388d59a426d9a4087",
        "artSha256": "dfa157e604059b94c63cb49fe991e59864e3933db6495faced9761181052b1ea"
      },
      "rabbit": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "89434b82f5f16a9336dff1207603d8860bdfd5a65a376f8a276996195d051a9b",
        "artSha256": "3a32c9b7bd8c75807830be0d38038fb9458649424691d189679741801911b8cf"
      },
      "rainbow": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3792cf54d31f20fd7383376db4bb9f3c04406a0292dd51a4c710f193dbc8a986",
        "artSha256": "275fdcf2569e8da574d22dd8c11cca858476d6cb1a0169e56606bc4fcee6690d"
      },
      "sun": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "143a45ca52cbe23997a9462d4307c6c0b2ac279ee576455355420d958f123798",
        "artSha256": "801b651d8a6cbe05277912e0bebdcd13c792f4b509f2a39ad1ba1ab012a9411e"
      },
      "sock": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c0f0faed5512cc5c01a57e186f8fb446f0b0bfdc05d7fcabb27299821b7879e7",
        "artSha256": "8f08528f42b9eab70774a9a503db7adaa875a51a17a36bd24b53414ff1c9a72f"
      },
      "soap": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "74b7262cd8be4dfe1f6af727562b60207232bb3a51579d645569caa249d6cbc7",
        "artSha256": "15172badf70c4280c42f7ec93b2eb485fe369215f1adcdeb8bbcebc37f9a1270"
      },
      "sand": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "32ca786a8e634c4603305e541e96170f1db2116b25b77e087d50a29a5b936a88",
        "artSha256": "cac8ca820ac58edb22c68ba264e52188930df113b9c6514024ac0340bea39203"
      },
      "seal": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "412e0fe06de73ef49e88dce0fab222ccf20afc0befddbd5f8ee690b009e52266",
        "artSha256": "2ad8cc2737feb21edbefaf0c34a1709bcf8d25010bdc25cea2475a3a6a1e86a8"
      },
      "top": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "520ba506fa552cd0271b11c837fc14424ac2622e8d49c2b4259aa7813c271a80",
        "artSha256": "4a8acf0f988914953df39fc995130bf28b659e55c9d0c08b53b57b9fd26f0189"
      },
      "tub": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "e134b6c4e7dd88be2e01c393ca1db14e585d9d791ddb080cee61d4c8dc547059",
        "artSha256": "ced2e273504a9d83156ac51ef240d15661174de36468daccbc4b07c27c219f0b"
      },
      "tent": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4f8e3d26a4c917e716cd54f4ffea7b58deb9c12013a92e7c391c0af60b9ac3e2",
        "artSha256": "e0d75a5ed198dac69191aed7e285eb338153e6b63f936d5bbc9708c108804f02"
      },
      "tiger": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c257b695f942228ddf7a5e47dfa4fe4648a7a09e11431d4890b11191ef0846bc",
        "artSha256": "f04edbb309712e29bdbb7bc13f01648bba8043bea89c5d4f08adbd53d8dd0cfd"
      },
      "towel": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0116f4b9bcea410a587b61330d3fc88ab4a4dfddfa0ff76e48fbf088dc19d308",
        "artSha256": "dd20f4193be0614f0ea2abeb20c032b71ed768ccc1dadb0f6adf0cccb5d03e7b"
      },
      "up": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0b2c4a2da607b06997df1e46d58a553f1efec4b12f0c58aca413547b5642ff41",
        "artSha256": "4732231f9d93c60a0d24c5fd5312117337fd27df28e1f75993d552b9af612993"
      },
      "umbrella": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cb9cce1cb72fa03ca023eb0b506bd75f31504e8960a3d77ec2c9376b6fc91900",
        "artSha256": "4df683e653abaad90e8293f77ee5936cf8d4f61e0c51ba1a02abf5c6e12d700b"
      },
      "underwear": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "bca78d79e565f91e05d160f12fd2f4816254dd3c88263850664a0d913f957812",
        "artSha256": "35fcdf5f67d7a70c8f57b95ec2cf3b2dfaa13f4aeff965aee9eb8a877207ba7b"
      },
      "umpire": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ad28b73b1069d35f6ce0c9a7dec1f89b5a999c847b36b8092be50a97580e9775",
        "artSha256": "75bf4a4a292683c2f581d6af8d52f8e552808e256460710c388982e2f23dfb63"
      },
      "upside-down": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "949bae7fb807c324597e699ec0eb8739598fc813662243e072751fd8d4b6f49e",
        "artSha256": "ef06632c49514b14778da71c89341395db9ddd7d9e772de8e193b02811bbd853"
      },
      "van": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5137cd948060c60df88f91fb51f0ce9eaa98dd5c92403bbce90883eee553b18a",
        "artSha256": "b16add9e4aa5ab426b98d4b0570807fed21b5e40054c61105d98a49901e572a0"
      },
      "vest": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2b60535bd9f6d1d3af61a90fa364b1bc620707fe21582cff456a65e4befb454b",
        "artSha256": "00928567f418a408686fdf22717ef4d8ed8df7895fd1d87c9ae85ce554d3d0d4"
      },
      "vase": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "69abee885a8736c175aa950a27d24df0d0f2c22965f686bc57853436cab9f87f",
        "artSha256": "e8f3530978bfed8253f63a6d4c5435895af407794d5b9ae63939ad6a881e80a0"
      },
      "vine": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8aeb33dc9567c0d3814526029fe7979a05877fd000e002a30b60c144ab24718b",
        "artSha256": "5694e3be2537ed8c1d229822c033ed70749e4f98ce04c950d5b3a18351d280dc"
      },
      "violin": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "fa0396705098516cc25cd88f6e8c3da370bcce959b3670c17cb8740ec1d4a123",
        "artSha256": "2c3f536f61cd775b228678405c228828fb4736a48cad7c6e85eced71687a3a09"
      },
      "web": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "2d7c8a993e431e2cc0b3ef2297e147ecc72bef9ecb17c3ee6d245ae2f2a73d93",
        "artSha256": "8a09583d41a5e0842c1be8fdceecfd8096a36acbfb7f4eb951d4e8af0dd8050b"
      },
      "window": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d490beb26cd74fca0f5f20233c6b5120a0716ac87b289ae379a44c91dd656bdb",
        "artSha256": "72c3220effb72d60ea710ab846fb53141129d9855d73fcb4aa1b5b05f14efe16"
      },
      "wagon": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "21e350984b313515ad62175498b4651e099c63ec735752c25accb331b7cd5693",
        "artSha256": "ff38c7d0dde8712dceb1b105bb7719ed2b5403aedc41714c377e73670abc8b0e"
      },
      "wolf": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "99da157040b36de80113d05f962c91c4f4e3a7dd59e1575ddd75588141f67889",
        "artSha256": "e91324cee4f09194eed4862572f970a5fcc50cf2573c5eb841a6772f28f93d62"
      },
      "wave": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d9356a431863905b9e1da592207967ab681a95a3b0df389a62313c667e0f86d3",
        "artSha256": "c749744e411cc1ac1055e0f806734411059f64082c1ec9ef62af6f95e2e1b3ef"
      },
      "x-ray": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "017c065442d725b0f37dc166d393434b1484a9013793b25015c1d241f3d1b903",
        "artSha256": "5822c359aa442128b449b3875ae73ebab4c88e1c1c186913bfde91d54f57a316"
      },
      "xylophone": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "81442a3ff01fb9c34ab7c17f098f18b0f73f69e52e365d0ccf8db89c6a65b25b",
        "artSha256": "eb1a4f200c8cb3030ec8daf9c1a9abbe3a66245698284a9f1412ad904d2f265b"
      },
      "yarn": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "88e5241b375e12c5a53e79e012aee77c6b2242159c09377d3f850242174a3b1f",
        "artSha256": "91d7af93fca9fec424812dd2ab8f83398f277749ebacbde56699c5f2dbca696f"
      },
      "yak": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3bc999b9c9b98f42c9990ae0f6d015d22c17c73cc5a519f9299fe19039ff5c9f",
        "artSha256": "67fdea472a097ce60d24225144ebf5633865f539ee37401a1de36db33898cd97"
      },
      "yo-yo": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "8e1f1dd8e3cc9df97fe0ad6eab386f0a912429686e3315e8d6386f043c73f8eb",
        "artSha256": "80648899a4b974f06a1b60f239566ceefc166e9a305d3a31f91ad26d57dd2025"
      },
      "yogurt": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4dc55b36a35f8420d77611e427a6a858494e2738bf87be10a5936f203d368495",
        "artSha256": "9baf1c3405a99351998feea17158c0b1aadb5a5e5c6a6d5fe345c951f1fe4209"
      },
      "yawn": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6a19af99b0e6efe02c3daf64f4d2ecd535df7308d7e123a397f6bae0636454e3",
        "artSha256": "fcfaccc3269a1af964444659f685ea11dbee3eb4589de3e54482e9acd3cb0234"
      },
      "zoo": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "6a0a6b1336216de895a7a8df164ac4f8b3ea551f63eb4177e3be25c89cf0b99a",
        "artSha256": "119c88a2f115c073f4e2cf612c766acfe9bb9a194879ed0cc87c9af446fb5adf"
      },
      "zebra": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "00d92949c109e450fcd134d8a9f930204b89c16b699f558c5b36d5975b622adc",
        "artSha256": "fa1852166e6add5dd27e6ef4135fb5cf6e022cbe1567647faf9952ffb560c9c4"
      },
      "zipper": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0fc3d06d6879e5624d597cbd32eef80832eadb5bc8a6327ec0eacb67b72159fe",
        "artSha256": "48b5a3112f240e4816687548876f0f8cb6b06c370ec9f93a66b1a6be604117b2"
      },
      "zero": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b5f98786ca0b6f9d6be369d938fedec208aab12b2703abcd009a66b6a60df47b",
        "artSha256": "a20e215d09ffec9c9944e94c779caa766cc30b13c1bce1225499756288356ab6"
      },
      "zucchini": {
        "version": 2,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "0e6f43aeb2131f3dfb755b5aa775e7156d2c055a069e6a3b7e758d2af6c86747",
        "artSha256": "4fa3c95d6c8d4014421f0b65072677e6951f68167f23e02fac7e5742e9ca849b"
      }
    },
    "letters": {
      "A": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b8c3613a22aca405ba452edf2cac931d847649be74f1a6325272c9d1d756b111"
      },
      "B": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c6b1d731b2425df17dae7508aaa73c762c440cccdf6e688774412c3c49d395a6"
      },
      "C": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a5200d2abe41d1c00d358e6b8c0de447e9b0ac8a6451c9f7a38115f701cad449"
      },
      "D": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "bee521f31f5938bd7bf0c6687596c236f923f0a873595bbcc13c932e36af8820"
      },
      "E": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "9eda4bf7c19fce50a9731bb37d1c51922466671ba10e6ac7f974a5c1cda12720"
      },
      "F": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "67916044202f107cbaf5c882588b863e89796ca4d09b14b7f8bb58b507fa14e9"
      },
      "G": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "cefb2574f65ad568c99baaab3e50ac59a4d8846c4e51bfeba72bbe0459005edd"
      },
      "H": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "23bf9c0ab760d548962ada7b11cf4f34e69ca721a7bad4c5d1d425410d46cbd7"
      },
      "I": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "b8a812958e88d615d6438fbb20fbaed89337275490690fca9b024a60a94785da"
      },
      "J": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "446ac092c62f702f9bc62aea680c33bb32919bf5eeb56423b679d24cd799ed34"
      },
      "K": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a5200d2abe41d1c00d358e6b8c0de447e9b0ac8a6451c9f7a38115f701cad449"
      },
      "L": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "c8771be02aef0c1c72170ef84f5d4feb0f1cc6e63d1f37150b631ab3df714381"
      },
      "M": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "a4e17c1619c532ff7f0dc8061569226d190dc6fb4c6c3284c83d39b29fc7b47c"
      },
      "N": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "37e4965d27d4efe1c140a92e77cbed8b138e3ce4b643e4d73f0158cfeeda9cf3"
      },
      "O": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "89c589ea87a5a40e3ae6da1eef53d001242505c0cda6ec867c3e70f88ebe32a9"
      },
      "P": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "dbd5467161a078ad67de52559f86289368043d6292dd80ff8dd3ced3011ef4a1"
      },
      "Q": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "af0f461340ca6e952579b336460f04f0f1ca0eaa132c66f218f051bc83775c8b"
      },
      "R": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "821ff3a5e5eeabaacb17f299d913d89078fd79c1909720b1b7dd1ee8a9f6bb50"
      },
      "S": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "5a115a81ca5abdf4a533a62df610a1e3ff624e89217283bfa24e9e7c434f9297"
      },
      "T": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "3d6159e396d37be3b742e0648378fb2285b7c6ad17651b7bf3e2413c571eb39f"
      },
      "U": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "ac8732007e2c31ee4e12d9d51675b22bc069d6ff5ed9a740228e31e6d7ce9e4c"
      },
      "V": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "282d2524f6d0ec78df3c089c2602728f2672d87bd07d7f7de03d94877920a1c1"
      },
      "W": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "d34c0bc75951a33223d352059dbd8b18db2fc53bc4544950f8eb520c588ce1c8"
      },
      "X": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "4f54e93d270496081cf4afee57386f8bc00011ae94ce66b0b5dd4f1f40a392ae"
      },
      "Y": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "18454606237ae803d11d6f897213b91b028acdb684969ec2d8252cc4b4d6bfa2"
      },
      "Z": {
        "version": 1,
        "record": "assets/sound-hunt/ATTRIBUTION.md#family-play-approval",
        "audioSha256": "daebedd0cc469ccc2f1a86fbc73523b518c24d6a0c43ef7d12ad4ad807139850"
      }
    }
  };
  if (typeof module === "object" && module.exports) module.exports = approvals;
  else root.SoundHuntApprovals = approvals;
})(globalThis);
